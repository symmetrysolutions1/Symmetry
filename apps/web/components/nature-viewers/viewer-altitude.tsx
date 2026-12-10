"use client";

import { useEffect, useState } from "react";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";
import styles from "./viewer-altitude.module.css";

function altitudeLabel(map: MapLibreMap) {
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
  const metersAboveGround = Math.max(0, (altitude ?? 0) - ground);
  return metersAboveGround >= 1000
    ? `ALT. VISOR · ${(metersAboveGround / 1000).toFixed(1)} KM`
    : `ALT. VISOR · ${Math.round(metersAboveGround / 10) * 10} M`;
}

export function ViewerAltitudeReadout({ map }: { map: MapLibreMap | null }) {
  const [label, setLabel] = useState("ALT. VISOR · —");

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    const mapEvents = map as MapLibreMap & { off?: (event: string, listener: () => void) => void };
    const update = () => {
      if (cancelled) return;
      try {
        const nextLabel = altitudeLabel(map);
        setLabel((current) => current === nextLabel ? current : nextLabel);
      } catch {
        // Keep the last valid camera readout until MapLibre finishes loading.
      }
    };
    update();
    for (const event of ["zoom", "zoomend", "moveend", "pitchend", "rotateend"]) map.on(event, update);
    map.once("load", update);
    return () => {
      cancelled = true;
      for (const event of ["zoom", "zoomend", "moveend", "pitchend", "rotateend"]) mapEvents.off?.(event, update);
    };
  }, [map]);

  if (!map) return null;
  return <div className={styles.readout} title={label} aria-label={label}>{label}</div>;
}

