// Capture the home layout before React replaces the composer with the follow-up bar.
export function captureSend(input, first) {
  if (!input?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  if (!first) return { first }
  const box = input.getBoundingClientRect()
  const style = getComputedStyle(input)
  return {
    first,
    form: input.form.getBoundingClientRect(),
    x: box.left + parseFloat(style.paddingLeft),
    y: box.top + parseFloat(style.paddingTop),
  }
}

export function animateSend(origin, results, input) {
  const report = results.querySelector('.report')
  report.dataset.sent = ''
  const animations = []
  const ease = 'cubic-bezier(.3,.12,.18,1)'
  function play(el, from, duration, delay = 0, to = {}) {
    animations.push(el.animate([from, to], { duration, delay, easing: ease, fill: 'backwards' }))
  }
  function reveal(selector, delay, duration, rise = 10) {
    for (const el of report.querySelectorAll(selector)) {
      play(el, { opacity: 0, transform: 'translateY(' + rise + 'px)' }, duration, delay)
    }
  }

  if (origin.first) {
    const form = input.form
    const dock = form.parentElement
    const end = form.getBoundingClientRect()
    const bubble = report.querySelector('.query span')
    const target = bubble.getBoundingClientRect()
    const style = getComputedStyle(bubble)
    const dx = origin.x - target.left - parseFloat(style.paddingLeft)
    const dy = origin.y - target.top - parseFloat(style.paddingTop)
    const start = origin.form

    // Keep the report viewport stable while the composer changes shape.
    const fixedHeight = { height: dock.offsetHeight + 'px' }
    play(dock, fixedHeight, 480, 0, fixedHeight)
    const formStart = {
      transform: `translate(${start.left - end.left}px, ${start.top - end.top}px)`,
      width: start.width + 'px',
      height: start.height + 'px',
      borderRadius: '34px',
    }
    play(form, formStart, 480, 0, { width: end.width + 'px', height: end.height + 'px' })
    const toolsY = (start.height - end.height) / 2 - 9
    play(form.querySelector('.tools'), { transform: `translateY(${toolsY}px)` }, 480)
    play(form.querySelector('.tools button'), { opacity: 0 }, 180, 180)
    play(input, { opacity: 0 }, 180, 230)
    const bubbleStart = { transform: `translate(${dx}px, ${dy}px)`, backgroundColor: 'transparent' }
    play(bubble, bubbleStart, 430, 30)
    play(results.closest('.hero').querySelector('.top'), { opacity: 0 }, 240, 140)
  } else {
    reveal('.query span', 0, 200, 8)
  }

  const start = origin.first ? 345 : 65
  const evidence = start + (origin.first ? 200 : 125)
  reveal('.answer-title', start, 240)
  reveal('.response', start + 45, 240)
  reveal('.evidence', evidence, 310, 16)
  reveal('.footnote, .source-note, .follow', evidence + 55, 240)
  return () => animations.forEach((animation) => animation.cancel())
}
