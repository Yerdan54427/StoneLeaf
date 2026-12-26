"""Convert SUMO output to the StoneLeaf response format. Python 3.11, standard library only."""
import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src" / "data"
LABELS = {
    "balanced": "AI 自主配时", "people": "行人优先", "island": "减少二次停等",
    "cars": "车辆优先", "traffic": "缓解长队", "east": "东进口优先",
    "west": "西进口优先", "north": "北进口优先", "south": "南进口优先",
    "ew": "东西双向优先", "ns": "南北双向优先",
}
DIRECTIONS = {"east": "E", "west": "W", "north": "N", "south": "S", "ew": "EW", "ns": "NS"}


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")


def records(directory):
    path = directory / "decisions.jsonl"
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def totals(directory, route_hash):
    result = read(directory / "complete.json")
    if result["routes_sha"] != route_hash or result["day"] != "Wed" or result["demand_variant"] != 128001:
        raise ValueError("Demand mismatch")
    if any(result.get(k, 0) for k in ("prefix_mismatch", "vehicles_unfinished", "people_unfinished",
                                      "person_teleports", "vehicle_teleports", "path_mismatch_people")):
        raise ValueError("Incomplete SUMO episode")
    with (directory / "vehicles.csv").open(encoding="utf-8-sig", newline="") as f:
        cars = list(csv.DictReader(f))
    with (directory / "walks.csv").open(encoding="utf-8-sig", newline="") as f:
        main = [row for row in csv.DictReader(f) if row["facility"] == "main"]
    for rows, field, key in [(cars, "wait_s", "vehicle_wait_s"), (main, "wait_s", "main_leg_wait_s"),
                             (main, "island_stop_s", "mean_island_stop_s")]:
        mean = sum(float(row[field]) for row in rows) / len(rows)
        if abs(mean - result[key]) > 1e-6:
            raise ValueError(f"Wrong {key}")
    arms = {}
    for arm in "EWNS":
        waits = [float(row["wait_s"]) for row in cars if row["arm"] == arm]
        arms[arm] = {"n": len(waits), "wait": round(sum(waits) / len(waits), 6)}
    if sum(a["n"] for a in arms.values()) != result["vehicles"] or len(main) != result["main_legs"]:
        raise ValueError("Wrong sample size")
    return dict(car=result["vehicle_wait_s"], walk=result["main_leg_wait_s"],
                island=result["mean_island_stop_s"], stops=result["island_stop_n"],
                collision=result["collision_events"], jam=result["jammed_people"], arms=arms)


def plan(logs):
    return [[r["meta"]["t"], r["meta"]["arm"], r["move"], r["stamp"]] for r in logs]


def replay_decision(reference, logs, focus):
    """Pair two motor decisions made from identical observations and SUMO probes."""
    index = next(i for i, r in enumerate(logs) if r["meta"]["t"] == focus and r["interface"] == "motor")
    old, record = reference[index], logs[index]
    if any(old[k] != record[k] for k in ("meta", "stamp", "obs", "ref", "reports")):
        raise ValueError("Cannot compare decisions from different states or probes")
    q, ref = record["meta"], record["ref"]
    moves = dict(zip("HABCDEF", (0, -2, -3, -5, 2, 3, 5)))
    before, after = (r["choices"][-1]["probs"] for r in (old, record))
    if before.keys() != after.keys() or any(moves[max(probs, key=probs.get)] != r["move"]
                                            for r, probs in ((old, before), (record, after))):
        raise ValueError("Unexpected legal actions or selected move")
    options = []
    for token, probability in after.items():
        delta = moves[token]
        probe = record["reports"][str(delta)] if delta else ref
        options.append(dict(delta=delta, walk=probe["P"] - ref["P"], car=probe["V"] - ref["V"],
                            base=before[token], probability=probability))
    return dict(t=focus, arm=q["arm"], other=q["pay_arm"], green=q["green"], nextGreen=q["pay_green"],
                horizon=q["end"] - focus, probes=record["probes"], options=options)


def difference(reference, logs):
    for old, record in zip(reference, logs):
        q = record["meta"]
        if [q["t"], q["arm"], record["stamp"]] != [old[0], old[1], old[3]]:
            raise ValueError("Observation differs before first decision change")
        if old[2] == record["move"]:
            continue
        report = record["reports"].get(str(record["move"])) if record["move"] else record["ref"]
        return dict(t=q["t"], arm=q["arm"], other=q.get("pay_arm"), green=q["green"],
                    nextGreen=q.get("pay_green"), before=old[2], after=record["move"],
                    calls=[op["id"] for op in record["calls"]], options=len(record["choices"][-1]["legal"]),
                    horizon=q["end"] - q["t"], queue=sum(record["obs"]["queued"]),
                    waiting=sum(record["obs"]["stopped"]), trial=report and [report.get("V"), report.get("P")])
    if len(reference) != len(logs):
        raise ValueError("Trace length changed without a control change")
    return None


def geometry(net):
    paths = []
    for e in net.findall("edge"):
        if e.get("function") not in (None, "crossing"):
            continue
        for lane in e.findall("lane"):
            kind = "cross" if e.get("function") == "crossing" else (
                "walk" if lane.get("allow") == "pedestrian" else "road")
            pts = [[round(float(v), 2) for v in pt.split(",")] for pt in lane.get("shape").split()]
            paths.append([kind, float(lane.get("width", 3.2)), pts])
    return paths


def clip(playback, focus, exe):
    """Extract a short scene from the applied signal plan, including actual person positions."""
    start = focus - 5
    net = ET.parse(playback / "b.net.xml").getroot()
    logic = net.find("tlLogic")
    if logic.get("type") != "static" or float(logic.get("offset")) != 0:
        raise ValueError("Expected the classroom signal schedule")
    # Read the through movement index from the SUMO network, never from the screen orientation.
    through = {}
    for link in net.findall("connection"):
        if link.get("tl") == logic.get("id") and link.get("dir") == "s":
            arm = link.get("from").removesuffix("_in")
            through.setdefault(arm, set()).add(int(link.get("linkIndex")))
    signals = []
    for phase in logic.findall("phase"):
        arm = phase.get("name").split("_")[0]
        colors = {phase.get("state")[number] for number in through[arm]}
        if len(colors) != 1:
            raise ValueError("Inconsistent through signal")
        signals.extend([arm + colors.pop()] * round(float(phase.get("duration")) * 2))
    with tempfile.TemporaryDirectory() as tmp:
        output = Path(tmp) / "fcd.xml"
        subprocess.run([exe, "-c", "b.sumocfg", "--device.fcd.begin", str(start), "--end", str(start + 36),
                        "--fcd-output", str(output)], cwd=playback, check=True, capture_output=True, timeout=90)
        steps = ET.parse(output).getroot().findall("timestep")
    frames, ids = [], {}
    for step in steps:
        tick = round(float(step.get("time")) * 2)
        dots = []
        for obj in step:
            x, y = float(obj.get("x")), float(obj.get("y"))
            if abs(x) > 102 or abs(y) > 74:
                continue
            index = ids.setdefault(obj.get("id"), len(ids))
            kind = 0 if obj.tag == "person" else 2 if obj.get("type") in ("truck", "bus") else 1
            dots.extend((index, round(10*x), round(10*y), round(float(obj.get("angle"))), kind))
        frames.append([signals[tick % len(signals)], dots])
    if len(frames) != 72 or round(float(steps[0].get("time")) * 2) != round(start * 2):
        raise ValueError("Incomplete trajectory")
    return {"start": start, "frames": frames}


def scenario(directory, key, base, exe):
    report = read(directory / "complete.json")
    logs = records(directory)
    metrics = totals(directory, base["route"])
    language = read(directory / "language.json")
    traces = language["steps"]
    delta = difference(base["plan"], logs)
    playback = directory / "playback"
    if hashlib.sha256((playback / "b.rou.xml").read_bytes()).hexdigest() != base["route"]:
        raise ValueError("Mismatched playback")
    if len(logs) != report["decisions"] or sum(len(z["choices"]) for z in logs) != report["calls"]:
        raise ValueError("Inconsistent model log")
    if key in DIRECTIONS:
        for step in traces:
            if not set(DIRECTIONS[key]) & {step["arm"], step["next"]}:
                raise ValueError("Wrong approach")
    return dict(**metrics, label=LABELS.get(key, "自定义配时"), goal=language["text"] or "恢复 AI 自主配时",
                first=delta, affected=len(traces), decisions=report["decisions"], calls=report["calls"],
                trials=report["trials"], motor=report["motor_changes"], walks=report["walk_opens"],
                clip=clip(playback, delta["t"] if delta else 381, exe))


def export(folder, exe):
    if "1.29.0" not in subprocess.check_output([exe, "--version"], text=True).splitlines()[0]:
        raise ValueError("Use SUMO 1.29.0")
    default = folder / "balanced"
    meta = read(default / "complete.json")
    reference = records(default)
    base = {"route": meta["routes_sha"], "plan": plan(reference),
            "weights": read(folder / "instructions.json")["weights"]}
    original = totals(folder / "original", base["route"])
    result = dict(vehicles=meta["vehicles"], people=meta["people"], legs=meta["main_legs"],
                  original=original, paths=geometry(ET.parse(default / "playback/b.net.xml").getroot()), cases={})
    decisions = {}
    for k in LABELS:
        item = scenario(folder / k, k, base, exe)
        decisions[k] = replay_decision(reference, records(folder / k), item["clip"]["start"] + 5)
        result["cases"][k] = item
        print(k, item["car"], item["walk"], item["calls"], flush=True)
    DATA.mkdir(exist_ok=True)
    write(DATA / "classroom.json", result)
    write(DATA / "decisions.json", decisions)
    write(ROOT / "tools" / "reference.json", base)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, help="Unpacked course-evidence directory")
    parser.add_argument("--sumo", default=os.getenv("MIX_SUMO", "sumo"))
    args = parser.parse_args()
    export(args.folder.resolve(), args.sumo)
