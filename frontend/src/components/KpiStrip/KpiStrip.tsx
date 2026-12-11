import styles from './KpiStrip.module.css'
import { kpiShape, kpiTemplateStyle, type KpiCardConfig } from './kpiShapes'

export type { KpiCardConfig, KpiUnit } from './kpiShapes'

interface KpiStripProps {
  cards: KpiCardConfig[]
  loading?: boolean
}

export default function KpiStrip({ cards, loading = false }: KpiStripProps) {
  const kinds = cards.map((card) => card.kind)

  return (
    <div
      className={styles.kpiStrip}
      data-lead={cards[0]?.lead ? 'true' : undefined}
      data-shape={kpiShape(kinds)}
      style={kpiTemplateStyle(kinds)}
      aria-busy={loading || undefined}
    >
      {cards.map((card) => (
        <div key={card.label} className={`${styles.kpiItem} ${card.lead ? styles.kpiItemLead : ''}`} data-kind={card.kind}>
          <span className={`${styles.kpiLabel} ${card.lead ? styles.kpiLabelLead : ''}`}>{card.label}</span>
          <span
            className={`${styles.kpiValue} ${card.lead ? styles.kpiLead : ''} ${loading ? styles.kpiValueLoading : ''}`}
            data-overflow="ellipsis"
            data-tone={card.tone}
            title={loading ? undefined : String(card.value)}
            aria-hidden={loading || undefined}
          >
            {loading ? '' : card.value}
          </span>
        </div>
      ))}
    </div>
  )
}
