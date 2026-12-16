import { fertilizers, livestock, plantingMethods, type Fertilizer, type Land, type Planting, type Plot } from "./land-model";
import styles from "./land-workspace.module.css";

type Farm = Land["farms"][number];
type LivestockOption = (typeof livestock)[number];
type PlotProps = { farms: Farm[]; plots: Plot[]; activeId?: string };
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

function plotName(farms: Farm[], plot: Plot) {
  return [farms.find((farm) => farm.id === plot.farmId)?.name, plot.name, plot.crop].filter(Boolean).join(" · ");
}

function PlotSelect({ farms, plots, activeId }: PlotProps) {
  return <label>Lote
    <select name="plot" required defaultValue={plots.some((plot) => plot.id === activeId) ? activeId : ""}>
      <option value="">Selecciona un lote</option>
      {plots.map((plot) => <option key={plot.id} value={plot.id}>{plotName(farms, plot)}</option>)}
    </select>
  </label>;
}

export function PlantingForm({ farms, plots, activeId, onPlant }: PlotProps & {
  onPlant: (plot: Plot, crop: string, planting: Planting) => void;
}) {
  if (!plots.length) return <p>Prepara un lote para iniciar la siembra.</p>;
  return <form onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const plot = plots.find((item) => item.id === data.get("plot"));
    const crop = String(data.get("crop") ?? "").trim();
    const method = plantingMethods.find((name) => name === data.get("method"));
    const date = String(data.get("date") ?? "");
    if (plot && crop && method && date) onPlant(plot, crop, { method, date });
  }}>
    <PlotSelect farms={farms} plots={plots} activeId={activeId} />
    <label>¿Qué vas a sembrar? <input name="crop" required maxLength={70} placeholder="Nombre del cultivo" /></label>
    <label>Método de siembra
      <select name="method" defaultValue="Semilla" required>
        {plantingMethods.map((method) => <option key={method}>{method}</option>)}
      </select>
    </label>
    <label>Fecha de siembra <input name="date" type="date" defaultValue={new Date().toLocaleDateString("sv-SE")} required /></label>
    <button type="submit">Registrar siembra</button>
  </form>;
}

export function FertilizingForm({ farms, plots, activeId, onFertilize }: PlotProps & {
  onFertilize: (plot: Plot, fertilizer: Fertilizer) => void;
}) {
  return <form onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const plot = plots.find((item) => item.id === data.get("plot"));
    const fertilizer = fertilizers.find((item) => item.id === data.get("fertilizer"));
    if (plot && fertilizer) onFertilize(plot, fertilizer.id);
  }}>
    {plots.length ? <PlotSelect farms={farms} plots={plots} activeId={activeId} />
      : <p>Registra una siembra para aplicar fertilizante.</p>}
    <fieldset className={styles.cards}>
      <legend>Tipo de fertilizante</legend>
      {fertilizers.map((fertilizer) => <label className={styles.optionCard} key={fertilizer.id}>
        <input type="radio" name="fertilizer" value={fertilizer.id} required />
        <strong>{fertilizer.name}</strong>
        <small>{fertilizer.use}</small>
      </label>)}
    </fieldset>
    <button type="submit" disabled={!plots.length}>Registrar fertilización</button>
  </form>;
}

export function AnimalFarmForm({ farms, selected, onFarm, onRegister }: {
  farms: Farm[];
  selected?: Farm;
  onFarm: (id: string) => void;
  onRegister: (option: LivestockOption) => void;
}) {
  return <>
    <label>Finca <select value={selected?.id ?? ""} onChange={(event) => onFarm(event.target.value)}>
      <option value="">Selecciona una finca</option>
      {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
    </select></label>
    <p>Costos simulados en COP.</p>
    <div className={styles.cards}>
      {livestock.map((animal) => {
        const constructed = selected?.structures?.some((item) => item.kind === animal.id);
        const purchased = selected?.improvements.includes(animal.id);
        return <button className={styles.optionCard} key={animal.id} type="button" disabled={!selected || constructed}
          onClick={() => onRegister(animal)}>
          <strong>{animal.name}</strong><small>{animal.structure}</small>
          <small>{constructed ? "Construido" : purchased ? "Listo para ubicar" : money.format(animal.cost)}</small>
        </button>;
      })}
    </div>
  </>;
}

export function HarvestForm({ farms, plots, onHarvest }: Omit<PlotProps, "activeId"> & {
  onHarvest: (weights: { plot: Plot; kg: number }[]) => void;
}) {
  return <form onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const weights = plots.map((plot) => ({ plot, kg: Number(data.get(plot.id)) }));
    if (weights.length && weights.every(({ kg }) => Number.isFinite(kg) && kg > 0)) onHarvest(weights);
  }}>
    {plots.map((plot) => <label key={plot.id}>
      {plotName(farms, plot)} · Cosecha en kg
      <input type="number" name={plot.id} min=".01" step=".01" required />
    </label>)}
    <button type="submit" disabled={!plots.length}>Registrar cosecha</button>
  </form>;
}
