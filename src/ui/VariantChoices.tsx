type Option<T extends string> = { value: T; label: string; ready?: boolean }

export function VariantChoices<T extends string>({
  value,
  options,
  disabled,
  onChange,
}: {
  value: T
  options: Option<T>[]
  disabled?: boolean
  onChange: (v: T) => void
}) {
  return (
    <div className="lb-field" role="group" aria-labelledby="lb-variant">
      <span id="lb-variant">Game</span>
      <div className="lb-variants">
        {options.map((o) => {
          const [name, ...rest] = o.label.split(' — ')
          const off = o.ready === false
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={o.value === value}
              disabled={disabled || off}
              onClick={() => onChange(o.value)}
            >
              <strong>{name}</strong>
              {rest.length ? <small>{rest.join(' — ')}</small> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}
