import { useState, type Ref } from "react";
import { area, cropGrowth, fertilizers, type Farm, type Planting, type Plot } from "./land-model";
import type { GuideCharacter } from "./land-guide-characters";
import { GuidePortrait } from "./land-guide-portrait";
import styles from "./land-plot-status.module.css";

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });
const measures = {
  Semilla: { name: "Largo de la semilla", unit: "mm", mm: 1 },
  Plántula: { name: "Altura de la plántula", unit: "cm", mm: 10 },
  Esqueje: { name: "Largo del esqueje", unit: "cm", mm: 10 },
};

export function PlantingSizeForm({ method, initialSizeMm, label, disabled, onSave }: {
  method: Planting["method"];
  initialSizeMm?: number;
  label: string;
  disabled?: boolean;
  onSave: (value?: number) => void;
}) {
  const measure = measures[method];
  return <form className={styles.sizeForm} onSubmit={(event) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("size");
    onSave(value ? Number(value) * measure.mm : undefined);
  }}>
    <label>{measure.name} al sembrar ({measure.unit})
      <input name="size" type="number" inputMode="decimal" min="0.01" step="0.01"
        placeholder="Opcional" defaultValue={initialSizeMm ? numberValue(initialSizeMm, measure.mm) : ""} />
    </label>
    <button type="submit" disabled={disabled}>{label}</button>
  </form>;
}

function numberValue(mm: number, factor: number) {
  return Number((mm / factor).toFixed(2));
}

function days(value: number) {
  return number.format(value) + (value === 1 ? " día" : " días");
}

export function PlotStatus({ dialogRef, farm, plot, onSaveSize, guide, onFinish }: {
  guide?: GuideCharacter; onFinish?: () => void;
  dialogRef: Ref<HTMLDialogElement>;
  farm: Farm;
  plot: Plot;
  onSaveSize: (size?: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const { planting, crop } = plot;
  const measure = planting && measures[planting.method];
  const fertilizer = fertilizers.find((item) => item.id === plot.fertilizer);
  const planted = new Date(planting?.date + "T12:00:00");
  const dated = Number.isFinite(planted.getTime());
  const growth = cropGrowth(crop ?? "", planting?.date);
  const cycle = growth.cycle;
  const harvest = dated && cycle ? new Date(planted.getTime() + cycle.days * 86400000) : null;
  const progress = Math.floor(growth.fraction * 100);
  const state = plot.harvested ? "Cosechado" : !crop ? (plot.prepared ? "Listo para sembrar" : "Sin preparar")
    : !harvest ? "Siembra registrada" : growth.ready ? "Cosecha estimada alcanzada"
    : growth.days === 0 ? "Recién sembrado" : growth.fraction >= .78 ? "Fructificación estimada" : "En crecimiento";
  return <dialog ref={dialogRef} className={styles.card} aria-labelledby="plot-status-title" onClose={() => { setEditing(false); onFinish?.(); }}>
    <header>
      <div>
        <small>{farm.name} · {plot.name}</small>
        <h2 id="plot-status-title">{crop || "Estado del lote"}</h2>
      </div>
      <form method="dialog"><button aria-label="Cerrar estado" type="submit">×</button></form>
    </header>
    <div className={styles.body}>
      {guide && <div className={styles.coach}><GuidePortrait character={guide} gesture="celebrate" />
        <span><strong>{guide.name}</strong> Aquí verás la edad y la cosecha estimada. Cierra con la × para terminar.</span></div>}
      <section className={styles.summary}>
        <strong>{state}</strong>
        <span>{number.format(area(farm, plot.points))} m²</span>
        {harvest && !plot.harvested && <>
          <progress max={1} value={growth.fraction} aria-label="Avance del ciclo estimado" />
          <span>{progress}% del ciclo</span>
          <span>{days(growth.days)} desde la siembra</span>
        </>}
      </section>
      {crop && !plot.harvested ? <>
        <h3>Siembra</h3>
        <dl>
          <div><dt>Método</dt><dd>{planting?.method || "Sin registrar"}</dd></div>
          <div><dt>Fecha de siembra</dt><dd>{dated ? date.format(planted) : "Sin registrar"}</dd></div>
          {!editing && <div><dt>{measure?.name ?? "Tamaño"} al sembrar</dt>
            <dd>{measure && planting?.initialSizeMm ? number.format(planting.initialSizeMm / measure.mm) + " " + measure.unit : "Sin registrar"}</dd></div>}
          <div><dt>Fertilizante</dt><dd>{fertilizer?.name ?? "Sin registrar"}</dd></div>
        </dl>
        {fertilizer && <p>{fertilizer.use}</p>}
        {measure && planting && (editing ? <PlantingSizeForm method={planting.method} initialSizeMm={planting.initialSizeMm}
          label="Guardar medida" onSave={(value) => { onSaveSize(value); setEditing(false); }} />
          : <button className={styles.edit} type="button" onClick={() => setEditing(true)}>
            {planting.initialSizeMm ? "Editar medida inicial" : "Añadir medida inicial"}
          </button>)}
        <h3>Primera cosecha estimada</h3>
        <dl>
          <div><dt>Duración del ciclo</dt><dd>{cycle?.months ?? "Sin estimación"}</dd></div>
          {harvest && cycle && <>
            <div><dt>Fecha orientativa</dt><dd>{date.format(harvest)}</dd></div>
            <div><dt>Tiempo restante</dt><dd>{days(Math.max(0, cycle.days - growth.days))}</dd></div>
          </>}
        </dl>
        <p>{!cycle ? "Este cultivo aún no tiene un ciclo definido." : !dated ? "Falta la fecha de siembra para calcular el avance."
          : "El avance se estima por tiempo. El clima, la variedad y el manejo pueden cambiar la fecha."}</p>
      </> : <p>{plot.prepared ? "Elige Iniciar siembra para registrar el próximo cultivo." : "Este lote aún no tiene una siembra activa."}</p>}
    </div>
  </dialog>;
}
