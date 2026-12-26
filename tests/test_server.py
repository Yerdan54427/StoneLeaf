"""No GPU or Python packages required. Run from the repository root."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import sys
import threading
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from serve import Agent, Web


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Web)
        self.server.page = b'test'
        self.server.agent = Agent(None, None, 1)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, payload=None, **headers):
        c = HTTPConnection('127.0.0.1', self.server.server_port, timeout=4)
        c.request(method, path, json.dumps(payload), {'Content-Type': 'application/json', **headers})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r.status, data

    def test_no_fabricated_live_results(self):
        code, b = self.request('GET', '/api/status')
        self.assertEqual((code, json.loads(b)), (200, {'live': False}))
        self.assertEqual(self.request('GET', '/tools/reference.json')[0], 404)
        headers = {'X-StoneLeaf': '1'}
        self.assertEqual(self.request('POST', '/api/jobs', {'text': '行人优先'}, **headers)[0], 503)
        self.assertEqual(self.request('POST', '/api/jobs', {'text': 'a', 'base': 'x'}, **headers)[0], 400)

    def test_other_origins_and_missing_header(self):
        self.assertEqual(self.request('GET', '/', Host='other.invalid')[0], 403)
        self.assertEqual(self.request('POST', '/api/jobs', {'text': 'A'})[0], 403)
        headers = {'Origin': 'https://other.invalid', 'X-StoneLeaf': '1'}
        self.assertEqual(self.request('POST', '/api/jobs', {'text': 'A'}, **headers)[0], 403)

    def test_reject_invalid_input_and_busy_gpu(self):
        agent = self.server.agent
        agent.runtime = Path('.')
        agent.latest = {'state': 'running', 'id': 'existing'}
        for text in [None, '   ', 'a' * 129, 'one\ntwo', '<|end|>']:
            self.assertEqual(agent.submit(text)[0], 400)
        self.assertEqual(agent.submit('照顾行人')[0], 409)
        self.assertEqual(self.request('GET', '/api/jobs/other')[0], 404)


if __name__ == '__main__':
    unittest.main()
