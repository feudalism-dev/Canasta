import { useCallback, useRef, useState } from 'react'

/** Live inner size of an element. */
export function useSize(): [(el: HTMLElement | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const watcher = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    watcher.current?.disconnect()
    watcher.current = null
    if (!el) return
    const read = () => {
      const s = getComputedStyle(el)
      const w = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
      const h = el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    read()
    watcher.current = new ResizeObserver(read)
    watcher.current.observe(el)
  }, [])
  return [ref, size]
}
