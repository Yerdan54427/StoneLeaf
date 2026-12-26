// Offline routing: choose only from verified runs. The live endpoint receives the user's words.
export const names = { E: '东', W: '西', N: '北', S: '南' }
export const scope = { east: 'E', west: 'W', north: 'N', south: 'S', ew: 'EW', ns: 'NS' }
const dirs = { 东: 'east', 西: 'west', 北: 'north', 南: 'south', 东西: 'ew', 南北: 'ns' }
const people =
  /行人|过街|过马路|老人|儿童|小朋友|学生|小孩|孩子|步行|斑马线|人群|人多|人先|先让人|先放人|人等|放学|走路/
const stronger = { people: 'island', cars: 'traffic' }
const weaker = { island: 'people', traffic: 'cars', people: 'balanced', cars: 'balanced' }

// The empty slot shows the textarea's placeholder. Leave custom drafts alone.
export function cyclePrompt(goals, value, key) {
  const index = goals.indexOf(value)
  if (index < 0 || (key !== 'ArrowDown' && key !== 'ArrowUp')) return undefined
  const step = key === 'ArrowDown' ? 1 : -1
  return goals[(index + step + goals.length) % goals.length]
}

export function interpret(raw, previous) {
  const s = raw.normalize('NFKC').replace(/[\s，。,.、！!？?]/g, '')
  if (!s) return { error: '请先输入你的路口问题。' }
  if (
    /全[部都向]?.{0,4}绿灯|闯红|全绿|全放|取消黄灯|取消全红|关闭信号|无视安全|绕过约束|忽略安全|同时放行所有/.test(
      s,
    )
  )
    return { error: '保留黄灯、全红和行人清空时间。请描述希望优先照顾的对象。', blocked: true }
  if (/早高峰|早晚|上午|早上|平峰|周一|周五|明天|周末|今天|星期[一五]|实时路况/.test(s))
    return { error: '本页只比较周三晚高峰的同一批人车。可以问“哪边来的车最多？”', blocked: true }
  if (/默认|均衡|平衡|取消偏好|取消指令|恢复正常|复原|正常控制|重置|还原/.test(s))
    return { key: 'balanced' }
  if (
    /流量|最多|车多的方向|哪(个|一)?(方向|边|侧)|车多吗|多少人|多少辆|路口概况|排队最长|等待最长/.test(
      s,
    ) &&
    !/优先|疏通|先放|先走|多放/.test(s)
  )
    return { key: previous || 'balanced', view: 'arms', reuse: true }
  if (
    /为什么|怎么调的|怎么改的|怎么决定|具体怎么|多少秒给|依据|怎么选|改了什么|改了哪|试算过程/.test(s)
  )
    return { key: previous || 'people', view: 'detail', reuse: true }
  if (
    previous &&
    /那车呢|那车辆呢|车辆等多久|那行人呢|代价|影响|效果如何|这次呢|刚才|上一次|相比之前|对比上一/.test(
      s,
    ) &&
    !/优先|尽可能|尽量|换成|改成|少等|减少/.test(s)
  )
    return { key: previous, view: 'summary', reuse: true }
  if (
    /^(再|更|还|稍微|再来|力度|偏好|优先级|可以)*(强|加强|提高|多|高|大|加大|激进|明显|增加)(一?点儿?|些|一点点|一些)?$/.test(
      s,
    )
  )
    return stronger[previous]
      ? { key: stronger[previous], relative: true }
      : { error: '没有更强的同类回放。可以指定“行人优先”或“车流优先”。' }
  if (
    /弱一点|缓一点|放缓|温和|保守一点|收一点|适当减|少一点|轻一点|别太猛|稳一点/.test(s) &&
    s.length <= 8
  )
    return weaker[previous] ? { key: weaker[previous], relative: true } : { key: 'balanced' }
  if (
    /(别|不要|不用|不想|不必|取消)(再)?(优先|照顾|先放|偏向)|(不要|取消|不想)(让)?(车流|车辆|行人|机动车|人|车|[东南西北]进口)优先/.test(
      s,
    )
  )
    return { error: '请直接说希望优先照顾谁，或输入“恢复 AI 自主配时”。' }
  if (/安全岛|二次|两次|等一次灯|一次过|一次走完|中间等|过完马路|一口气过|一趟过/.test(s))
    return { key: 'island' }
  const d = [...'东西南北'].filter((c) => s.includes(c)).join('')
  if (d) {
    if (
      !dirs[d] ||
      (people.test(s) && !/车/.test(s)) ||
      /往[东西南北]|向[东西南北]开|从[东西南北]到/.test(s)
    )
      return { error: '方向按来车的进口命名。请说“从北边来的车优先”，或指定“南北双向”。' }
    return { key: dirs[d] }
  }
  if (
    /优先(让|放行|照顾|考虑)?(车辆?|汽车|机动车|车流)|(车辆?|汽车|车流|机动车)(先走|优先|先过|为主)|先(放|让)(车辆?|汽车|机动车)|车有点堵|让车流顺/.test(
      s,
    )
  )
    return { key: 'cars' }
  if (people.test(s)) return { key: 'people' }
  if (
    /(车队|排队|堵车).{0,5}(好长|特别长|长|严重|厉害)|长队|堵死|太堵|堵得厉害|严重拥堵|尽可能减少车辆/.test(
      s,
    )
  )
    return { key: 'traffic' }
  if (/车|堵|拥挤|拥堵|通畅|疏通|缓堵/.test(s)) return { key: 'cars' }
  if (/配时|信号灯|优化|方案/.test(s)) return { key: 'balanced' }
  return { error: '未匹配到这类回放。试试“孩子们放学了，先让人过街”或“北侧来车优先”。' }
}

export const fmt = (n) => n.toFixed(2)
export function change(n, unit = ' 秒') {
  if (Math.abs(n) < 0.005) return '持平'
  return (n < 0 ? '少等 ' : '多等 ') + fmt(Math.abs(n)) + unit
}
export function tone(n) {
  return Math.abs(n) < 0.005 ? '' : n < 0 ? 'good' : 'cost'
}

export function initialComparison({ mode, id, previous, result }, data) {
  if (mode) return mode
  if (id === 'balanced') return 'original'
  return previous && previous !== result && previous !== data.cases.balanced ? 'last' : 'balanced'
}
