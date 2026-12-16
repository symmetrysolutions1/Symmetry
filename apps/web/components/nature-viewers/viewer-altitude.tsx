"use client";

import { useEffect, useState } from "react";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";
import styles from "./viewer-altitude.module.css";

function defaultCameraHeight(map: MapLibreMap) {
  const cameraMap = map as unknown as {
    getFreeCameraOptions?: () => { position?: { toAltitude?: () => number } | null };
    queryTerrainElevation?: (coordinate: [number, number]) => number | null;
  };
  let altitude = cameraMap.getFreeCameraOptions?.().position?.toAltitude?.();
  const center = map.getCenter();
  if (!Number.isFinite(altitude)) {
    const latitude = center.lat * Math.PI / 180;
    const metersPerPixel = Math.cos(latitude) * 2 * Math.PI * 6_378_137 / (256 * 2 ** map.getZoom());
    altitude = metersPerPixel * map.getContainer().clientHeight * .45;
  }
  const ground = cameraMap.queryTerrainElevation?.([center.lng, center.lat]) ?? 0;
  return (altitude ?? 0) - ground;
}

function altitudeLabel(map: MapLibreMap, measureHeight?: (map: MapLibreMap) => number | undefined) {
  const height = measureHeight ? measureHeight(map) : defaultCameraHeight(map);
  if (typeof height !== "number" || !Number.isFinite(height)) return "ALT. VISOR · —";
  const metersAboveGround = Math.max(0, height);
  return metersAboveGround >= 1000
    ? `ALT. VISOR · ${(metersAboveGround / 1000).toFixed(1)} KM`
    : `ALT. VISOR · ${measureHeight ? Math.round(metersAboveGround) : Math.round(metersAboveGround / 10) * 10} M`;
}

export function ViewerAltitudeReadout({ map, measureHeight, tone }: {
  map: MapLibreMap | null;
  measureHeight?: (map: MapLibreMap) => number | undefined;
  tone?: "sky";
}) {
  const [label, setLabel] = useState("ALT. VISOR · —");

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    const mapEvents = map as MapLibreMap & { off?: (event: string, listener: () => void) => void };
    const update = () => {
      if (cancelled) return;
      try {
        const nextLabel = altitudeLabel(map, measureHeight);
        setLabel((current) => current === nextLabel ? current : nextLabel);
      } catch {
        // Keep the last valid camera readout until MapLibre finishes loading.
      }
    };
    update();
    for (const event of ["zoom", "zoomend", "moveend", "pitchend", "rotateend", "resize"]) map.on(event, update);
    map.once("load", update);
    return () => {
      cancelled = true;
      for (const event of ["zoom", "zoomend", "moveend", "pitchend", "rotateend", "resize"]) mapEvents.off?.(event, update);
    };
  }, [map, measureHeight]);

  if (!map) return null;
  const className = [styles.readout, tone === "sky" && styles.sky].filter(Boolean).join(" ");
  const title = measureHeight ? `${label} sobre el terreno en el centro del visor` : label;
  return <div className={className} title={title} aria-label={label}>{label}</div>;
}
