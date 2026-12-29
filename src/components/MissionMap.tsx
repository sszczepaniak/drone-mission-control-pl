'use client';

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Layers,
  Undo2,
  Trash2,
  Zap,
  Crosshair,
  Flag,
  MapPin,
  Eye,
  Users,
  Radio,
  Navigation,
} from 'lucide-react';
import { DRA_ZONE_META } from '@/data/polandZones';
import type {
  AirspaceZoneFeature,
  DraZoneType,
  GnssHexCell,
  LatLng,
  MissionPlan,
  RangeBudgetResult,
  WeatherData,
} from '@/types/mission';

const ALL_DRA_TYPES: DraZoneType[] = [
  'DRA-P',
  'DRA-RL',
  'DRA-R',
  'DRA-RM',
  'DRA-RH',
  'DRA-T',
  'DRA-U',
  'DRA-I',
];

export type MapTool =
  | 'SELECT'
  | 'TAKEOFF'
  | 'LANDING'
  | 'WAYPOINT'
  | 'OBSTACLE'
  | 'CROWD'
  | 'EMI'
  | 'OBSERVER';

type BaseLayerId = 'dark' | 'osm' | 'satellite';

interface MissionMapProps {
  position: LatLng;
  zones: AirspaceZoneFeature[];
  gnssCells: GnssHexCell[];
  missionPlan: MissionPlan;
  weather: WeatherData | null;
  rangeBudget: RangeBudgetResult;
  droneMtOMGrams: number;
  plannerActive: boolean;
  mapTool: MapTool;
  onChangeMapTool: (t: MapTool) => void;
  onMapClick: (latlng: LatLng) => void;
  onUndoWaypoint: () => void;
  onClearRoute: () => void;
  onFetchEmi: () => void;
  emiLoading: boolean;
  theme: 'dark' | 'light';
}

const TILE_LAYERS: Record<
  BaseLayerId,
  { url: string; attr: string; label: string; className?: string }
> = {
  dark: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attr: '&copy; OpenStreetMap contributors',
    label: 'Taktyczna',
    className: 'mc-dark-tiles',
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attr: '&copy; OpenStreetMap contributors',
    label: 'OSM Mono',
    className: 'mc-light-tiles',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attr: 'Tiles &copy; Esri',
    label: 'Satelita',
  },
};

function makeBadgeIcon(label: string, bg: string, fg = '#fff', border = '#fff') {
  return L.divIcon({
    className: 'mc-custom-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:2px;background:${bg};border:1.5px solid ${border};color:${fg};font-size:10px;font-weight:800;font-family:monospace;">${label}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export default function MissionMap({
  position,
  zones,
  gnssCells,
  missionPlan,
  weather,
  rangeBudget,
  droneMtOMGrams,
  plannerActive,
  mapTool,
  onChangeMapTool,
  onMapClick,
  onUndoWaypoint,
  onClearRoute,
  onFetchEmi,
  emiLoading,
  theme,
}: MissionMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const zonesGroupRef = useRef<L.LayerGroup | null>(null);
  const gnssGroupRef = useRef<L.LayerGroup | null>(null);
  const missionGroupRef = useRef<L.LayerGroup | null>(null);
  const rangeGroupRef = useRef<L.LayerGroup | null>(null);
  const emiGroupRef = useRef<L.LayerGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerId>(
    theme === 'light' ? 'osm' : 'dark'
  );
  const [showZones, setShowZones] = useState(true);
  const [showGnss, setShowGnss] = useState(true);
  const [showRange, setShowRange] = useState(true);
  const [showEmi, setShowEmi] = useState(true);
  const [enabledDraTypes, setEnabledDraTypes] = useState<Set<DraZoneType>>(
    () => new Set(ALL_DRA_TYPES)
  );
  const [viewTick, setViewTick] = useState(0);
  const [renderedZoneCount, setRenderedZoneCount] = useState(0);

  const isDrawingMode = plannerActive && mapTool !== 'SELECT';

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (isDrawingMode) {
      map.closePopup();
    }
    map.getContainer().style.cursor = isDrawingMode ? 'crosshair' : '';
  }, [isDrawingMode]);

  const toggleDraType = (t: DraZoneType) => {
    setEnabledDraTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  };

  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // Keep map centered nicely when position jumps significantly (e.g. search)
  const lastCenteredRef = useRef<LatLng>(position);

  // Sync base layer with theme toggle on first switch
  useEffect(() => {
    setBaseLayer((prev) => {
      if (prev === 'satellite') return prev;
      return theme === 'light' ? 'osm' : 'dark';
    });
  }, [theme]);

  // Mount Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [position.lat, position.lng],
      zoom: 12,
      zoomControl: true,
      preferCanvas: true,
    });

    const tileCfg = TILE_LAYERS[baseLayer];
    baseTileRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attr,
      maxZoom: 19,
      className: tileCfg.className ?? '',
    }).addTo(map);

    zonesGroupRef.current = L.layerGroup().addTo(map);
    gnssGroupRef.current = L.layerGroup().addTo(map);
    rangeGroupRef.current = L.layerGroup().addTo(map);
    emiGroupRef.current = L.layerGroup().addTo(map);
    missionGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    });

    map.on('moveend zoomend', () => {
      setViewTick((t) => t + 1);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) {
      map.removeLayer(baseTileRef.current);
    }
    const cfg = TILE_LAYERS[baseLayer];
    baseTileRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attr,
      maxZoom: 19,
      className: cfg.className ?? '',
    }).addTo(map);
    baseTileRef.current.bringToBack();
  }, [baseLayer]);

  // Re-center when user selects a different location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const dLat = Math.abs(lastCenteredRef.current.lat - position.lat);
    const dLng = Math.abs(lastCenteredRef.current.lng - position.lng);
    if (dLat > 0.008 || dLng > 0.008) {
      map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 11), {
        duration: 0.6,
      });
      lastCenteredRef.current = position;
    }
  }, [position]);

  // Render DRA Zones with viewport bbox culling & Canvas performance
  useEffect(() => {
    const grp = zonesGroupRef.current;
    const map = mapRef.current;
    if (!grp || !map) return;
    grp.clearLayers();
    if (!showZones) {
      setRenderedZoneCount(0);
      return;
    }

    const bounds = map.getBounds().pad(0.15);
    const vMinLng = bounds.getWest();
    const vMaxLng = bounds.getEast();
    const vMinLat = bounds.getSouth();
    const vMaxLat = bounds.getNorth();
    const zoom = map.getZoom();

    const visible: AirspaceZoneFeature[] = [];
    for (const feature of zones) {
      if (!enabledDraTypes.has(feature.properties.type)) continue;
      const bb = feature.bbox;
      if (bb) {
        if (bb[2] < vMinLng || bb[0] > vMaxLng || bb[3] < vMinLat || bb[1] > vMaxLat) {
          continue;
        }
      }
      visible.push(feature);
    }

    // When zoomed far out over Poland, prioritize critical/larger zones to stay 60fps
    let toDraw = visible;
    const maxDraw = zoom < 8 ? 350 : zoom < 10 ? 750 : 1800;
    if (visible.length > maxDraw) {
      toDraw = [...visible]
        .sort((a, b) => {
          const sevDiff =
            DRA_ZONE_META[b.properties.type].severityOrder -
            DRA_ZONE_META[a.properties.type].severityOrder;
          if (sevDiff !== 0) return sevDiff;
          const areaA = a.bbox
            ? (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1])
            : 0;
          const areaB = b.bbox
            ? (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1])
            : 0;
          return areaB - areaA;
        })
        .slice(0, maxDraw);
    }

    // Draw lower severity first so DRA-P/DRA-RL sit visibly on top
    toDraw.sort(
      (a, b) =>
        DRA_ZONE_META[a.properties.type].severityOrder -
        DRA_ZONE_META[b.properties.type].severityOrder
    );

    const isUnder900g = droneMtOMGrams < 900;
    for (const feature of toDraw) {
      const p = feature.properties;
      const meta = DRA_ZONE_META[p.type] ?? DRA_ZONE_META['DRA-R'];
      const geoLayer = L.geoJSON(feature, {
        interactive: !isDrawingMode,
        style: () => ({
          color: meta.color,
          weight: p.type === 'DRA-P' || p.isCtr ? 1.8 : 1.1,
          fillColor: meta.fillColor,
          fillOpacity: p.type === 'DRA-P' ? 0.3 : p.type === 'DRA-RL' ? 0.22 : 0.14,
          dashArray: p.type === 'DRA-I' || p.type === 'DRA-T' ? '5 4' : undefined,
        }),
      });
      if (!isDrawingMode) {
        const ruleText = isUnder900g ? meta.rulesUnder900g : meta.rules900gTo25kg;
        const subtypeTag = p.pansaSubtype
          ? `<span style="background:rgba(148,163,184,0.22);padding:1px 5px;border-radius:4px;font-size:10px">${p.pansaSubtype}</span>`
          : '';
        const altText = p.altitudeLabel
          ? `${p.altitudeLabel} (${p.lowerLimitAglM}–${p.upperLimitAglM} m AGL)`
          : `${p.lowerLimitAglM}–${p.upperLimitAglM} m AGL`;
        const sourceText =
          p.source === 'PANSA_LIVE'
            ? 'PAŻP API live'
            : p.source === 'PANSA_KML'
              ? 'PAŻP DroneMap KML (sprawdź DroneTower)'
              : p.source === 'IMPORTED'
                ? 'Import własny'
                : 'Baza demo PL — sprawdź DroneTower';

        geoLayer.bindPopup(
          `<div style="max-width:270px">
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-bottom:4px">
            <span style="background:${meta.color};color:#fff;font-weight:700;padding:1px 6px;border-radius:4px;font-size:10px">${p.type}</span>
            ${subtypeTag}
            <strong style="font-size:12px">${p.code}</strong>
          </div>
          <div style="font-weight:600;margin-bottom:4px">${p.name}</div>
          <div style="font-size:11px;opacity:0.85;margin-bottom:4px">Wysokość: ${altText}<br/>Zarządzający: ${p.managerName}</div>
          <div style="font-size:11px;padding:6px;border-radius:6px;background:rgba(148,163,184,0.14);margin-bottom:4px">
            <strong>Zasada (${isUnder900g ? '&lt;900 g' : '900 g – 25 kg'}):</strong><br/>${ruleText}
          </div>
          <div style="font-size:10px;opacity:0.7">Źródło: ${sourceText}</div>
        </div>`
        );
      }
      geoLayer.addTo(grp);
    }
    setRenderedZoneCount(toDraw.length);
  }, [zones, showZones, droneMtOMGrams, enabledDraTypes, viewTick, isDrawingMode]);

  // Render GNSS H3 Hexes
  useEffect(() => {
    const grp = gnssGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    if (!showGnss) return;

    for (const cell of gnssCells) {
      if (cell.level === 'LOW') continue; // keep map clean, highlight anomalies
      const color = cell.level === 'HIGH' ? '#ef4444' : '#f59e0b';
      const poly = L.polygon(cell.boundary, {
        interactive: !isDrawingMode,
        color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: cell.level === 'HIGH' ? 0.24 : 0.14,
      });
      if (!isDrawingMode) {
        poly.bindPopup(
          `<div>
          <strong>Zakłócenia GNSS (${cell.level})</strong><br/>
          Komórka H3: <code>${cell.h3}</code><br/>
          Wynik degradacji ADS-B: <strong>${cell.score.toFixed(1)}%</strong><br/>
          Statki powietrzne: ${cell.total} (zdegradowane: ${cell.bad})
        </div>`
        );
      }
      poly.addTo(grp);
    }
  }, [gnssCells, showGnss, isDrawingMode]);

  // Render Range Rings
  useEffect(() => {
    const grp = rangeGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    if (!showRange) return;

    // Catalog range ring (capped visually at 15km)
    L.circle([missionPlan.takeoff.lat, missionPlan.takeoff.lng], {
      radius: Math.min(rangeBudget.catalogMaxRangeM, 15000),
      color: '#64748b',
      weight: 1.2,
      dashArray: '6 6',
      fill: false,
      interactive: false,
    }).addTo(grp);

    // Weather-adjusted safe RTH range ring
    L.circle([missionPlan.takeoff.lat, missionPlan.takeoff.lng], {
      radius: Math.min(rangeBudget.weatherAdjustedMaxRangeM, 15000),
      color: theme === 'dark' ? '#e4e4e7' : '#000000',
      weight: 1.4,
      fill: false,
      interactive: false,
    }).addTo(grp);

    // VLOS 500m reference ring
    L.circle([missionPlan.takeoff.lat, missionPlan.takeoff.lng], {
      radius: 500,
      color: theme === 'dark' ? '#a1a1aa' : '#52525b',
      weight: 1.1,
      dashArray: '3 5',
      fill: false,
      interactive: false,
    }).addTo(grp);
  }, [missionPlan.takeoff.lat, missionPlan.takeoff.lng, rangeBudget, showRange, theme]);

  // Render EMI sources
  useEffect(() => {
    const grp = emiGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    if (!showEmi) return;

    for (const src of missionPlan.emiSources) {
      if (src.lineCoords && src.lineCoords.length >= 2) {
        const line = L.polyline(src.lineCoords, {
          interactive: !isDrawingMode,
          color: '#f97316',
          weight: 2.5,
          opacity: 0.85,
          dashArray: '5 3',
        });
        if (!isDrawingMode) {
          line.bindPopup(
            `<strong>⚡ ${src.label}</strong><br/>Źródło: ${src.source === 'OSM_OVERPASS' ? 'OpenStreetMap' : 'Ręczne'}`
          );
        }
        line.addTo(grp);
      } else {
        L.circle([src.lat, src.lng], {
          radius: src.radiusM ?? 50,
          color: '#f97316',
          weight: 1,
          fillColor: '#f97316',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(grp);
        const marker = L.marker([src.lat, src.lng], {
          interactive: !isDrawingMode,
          icon: makeBadgeIcon('!', '#ea580c', '#fff', '#fed7aa'),
        });
        if (!isDrawingMode) {
          marker.bindPopup(
            `<strong>${src.label}</strong><br/>Typ EMI: ${src.type}<br/>Źródło: ${src.source === 'OSM_OVERPASS' ? 'OpenStreetMap' : 'Ręczne'}`
          );
        }
        marker.addTo(grp);
      }
    }
  }, [missionPlan.emiSources, showEmi, isDrawingMode]);

  // Render Mission Elements (Takeoff, Landing, Waypoints, Obstacles, Crowd Zones, Observer)
  useEffect(() => {
    const grp = missionGroupRef.current;
    if (!grp) return;
    grp.clearLayers();

    // Route polyline
    if (missionPlan.waypoints.length > 0) {
      const coords: [number, number][] = [
        [missionPlan.takeoff.lat, missionPlan.takeoff.lng],
        ...missionPlan.waypoints.map((w): [number, number] => [w.lat, w.lng]),
      ];
      if (!missionPlan.landing.sameAsTakeoff) {
        coords.push([missionPlan.landing.lat, missionPlan.landing.lng]);
      } else {
        coords.push([missionPlan.takeoff.lat, missionPlan.takeoff.lng]);
      }
      L.polyline(coords, {
        interactive: !isDrawingMode,
        color: theme === 'dark' ? '#ffffff' : '#000000',
        weight: 2.5,
        opacity: 0.95,
      }).addTo(grp);
    }

    // Waypoint markers
    missionPlan.waypoints.forEach((wp, idx) => {
      L.marker([wp.lat, wp.lng], {
        icon: makeBadgeIcon(
          String(idx + 1),
          theme === 'dark' ? '#f4f4f5' : '#000000',
          theme === 'dark' ? '#000000' : '#ffffff',
          theme === 'dark' ? '#000000' : '#ffffff'
        ),
      })
        .bindPopup(
          `<strong>${wp.label ?? `WP${idx + 1}`}</strong><br/>Wysokość: ${wp.altitudeAglM} m AGL<br/>${wp.lat.toFixed(5)}, ${wp.lng.toFixed(5)}`
        )
        .addTo(grp);
    });

    // Obstacles
    for (const obs of missionPlan.obstacles) {
      L.marker([obs.lat, obs.lng], {
        icon: makeBadgeIcon('▲', '#52525b', '#ffffff', '#e4e4e7'),
      })
        .bindPopup(
          `<strong>Przeszkoda VLOS: ${obs.label}</strong><br/>Wysokość: ${obs.heightM} m`
        )
        .addTo(grp);
    }

    // Crowd zones
    for (const cz of missionPlan.crowdZones) {
      const color = cz.type === 'CROWD_GATHERING' ? '#ef4444' : '#f59e0b';
      const crowdCircle = L.circle([cz.lat, cz.lng], {
        interactive: !isDrawingMode,
        radius: cz.radiusM,
        color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.22,
      });
      if (!isDrawingMode) {
        crowdCircle.bindPopup(
          `<strong>${cz.type === 'CROWD_GATHERING' ? 'Zgromadzenie osób (ZAKAZ)' : 'Możliwe osoby postronne'}</strong><br/>${cz.label} (promień ${cz.radiusM} m)`
        );
      }
      crowdCircle.addTo(grp);
    }

    // Observer marker + line to takeoff
    if (missionPlan.observer.enabled && missionPlan.observer.position) {
      const o = missionPlan.observer.position;
      L.polyline(
        [
          [missionPlan.takeoff.lat, missionPlan.takeoff.lng],
          [o.lat, o.lng],
        ],
        {
          interactive: !isDrawingMode,
          color: theme === 'dark' ? '#a1a1aa' : '#27272a',
          weight: 1.5,
          dashArray: '4 4',
        }
      ).addTo(grp);
      L.marker([o.lat, o.lng], {
        icon: makeBadgeIcon('O', '#27272a', '#ffffff', '#a1a1aa'),
      })
        .bindPopup(
          `<strong>Obserwator: ${missionPlan.observer.name || 'Brak nazwy'}</strong><br/>Kanał: ${missionPlan.observer.channel}`
        )
        .addTo(grp);
    }

    // Landing marker (if separate)
    if (!missionPlan.landing.sameAsTakeoff) {
      L.marker([missionPlan.landing.lat, missionPlan.landing.lng], {
        icon: makeBadgeIcon('L', '#15803d', '#ffffff', '#dcfce7'),
      })
        .bindPopup(`<strong>Miejsce lądowania (L)</strong><br/>Nawierzchnia: ${missionPlan.landing.surface}`)
        .addTo(grp);
    }

    // Takeoff marker (always on top)
    L.marker([missionPlan.takeoff.lat, missionPlan.takeoff.lng], {
      icon: makeBadgeIcon(
        'T',
        theme === 'dark' ? '#ffffff' : '#000000',
        theme === 'dark' ? '#000000' : '#ffffff',
        theme === 'dark' ? '#000000' : '#ffffff'
      ),
      zIndexOffset: 500,
    })
      .bindPopup(
        `<strong>Miejsce startu / Pilot (T)</strong><br/>Nawierzchnia: ${missionPlan.takeoff.surface}<br/>${missionPlan.takeoff.lat.toFixed(5)}, ${missionPlan.takeoff.lng.toFixed(5)}`
      )
      .addTo(grp);
  }, [missionPlan, theme, isDrawingMode]);

  const windDeg = weather?.current.windDirection10mDeg ?? 0;
  const windMs = weather?.current.windSpeed10mMs ?? 0;

  const toolButtons: { id: MapTool; label: string; Icon: typeof Crosshair }[] = [
    { id: 'SELECT', label: 'Punkt', Icon: Crosshair },
    { id: 'TAKEOFF', label: 'Start', Icon: Navigation },
    { id: 'LANDING', label: 'Lądowanie', Icon: Flag },
    { id: 'WAYPOINT', label: '+ Trasa', Icon: MapPin },
    { id: 'OBSTACLE', label: '+ Przeszkoda', Icon: Eye },
    { id: 'CROWD', label: '+ Osoby', Icon: Users },
    { id: 'EMI', label: '+ EMI', Icon: Radio },
    { id: 'OBSERVER', label: 'Obserwator', Icon: Layers },
  ];

  return (
    <div className="mc-card overflow-hidden flex flex-col">
      {/* Map Toolbar */}
      <div
        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b text-[11px] no-print"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(['dark', 'osm', 'satellite'] as BaseLayerId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBaseLayer(id)}
              className="px-2 py-0.5 rounded-[2px] font-bold uppercase text-[10px] cursor-pointer transition"
              style={{
                background:
                  baseLayer === id ? 'var(--accent)' : 'var(--bg-surface-2)',
                color:
                  baseLayer === id ? 'var(--accent-fg)' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {TILE_LAYERS[id].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
            />
            <span>DRA</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={showGnss}
              onChange={(e) => setShowGnss(e.target.checked)}
            />
            <span>GNSS</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={showRange}
              onChange={(e) => setShowRange(e.target.checked)}
            />
            <span>Zasięg</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={showEmi}
              onChange={(e) => setShowEmi(e.target.checked)}
            />
            <span>EMI</span>
          </label>
        </div>
      </div>

      {/* Mission Planner Map Tool Bar */}
      {plannerActive && (
        <div
          className="px-3 py-1.5 flex flex-wrap items-center gap-1 border-b text-[10px] no-print"
          style={{
            background: 'var(--bg-surface-2)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span className="uppercase mr-1" style={{ color: 'var(--text-muted)' }}>
            narzędzie:
          </span>
          {toolButtons.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeMapTool(id)}
              className="px-2 py-0.5 rounded-[2px] flex items-center gap-1 cursor-pointer font-medium transition"
              style={{
                background:
                  mapTool === id ? 'var(--accent)' : 'var(--bg-surface)',
                color:
                  mapTool === id ? 'var(--accent-fg)' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}
          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={onFetchEmi}
              disabled={emiLoading}
              className="mc-input px-2 py-0.5 flex items-center gap-1 cursor-pointer font-medium uppercase hover:border-[var(--text-primary)]"
              title="Pobierz pobliskie linie energetyczne i maszty BTS z OpenStreetMap"
            >
              <Zap className="w-3 h-3" />
              {emiLoading ? '...' : 'EMI OSM'}
            </button>
            <button
              type="button"
              onClick={onUndoWaypoint}
              disabled={missionPlan.waypoints.length === 0}
              className="mc-input px-1.5 py-0.5 cursor-pointer disabled:opacity-40"
              title="Cofnij ostatni punkt trasy"
            >
              <Undo2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onClearRoute}
              disabled={missionPlan.waypoints.length === 0}
              className="mc-input px-1.5 py-0.5 cursor-pointer disabled:opacity-40"
              title="Wyczyść trasę"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Map container + Wind Rose HUD */}
      <div className="relative h-[430px] sm:h-[520px] lg:h-[560px] w-full">
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Monochrome Wind Rose HUD */}
        <div
          className="absolute top-3 right-3 z-[400] rounded-[2px] p-2 text-center pointer-events-none"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="text-[8px] uppercase tracking-widest mb-1"
            style={{ color: 'var(--text-muted)' }}
          >
            wiatr 10m
          </div>
          <div
            className="relative w-11 h-11 mx-auto rounded-full flex items-center justify-center"
            style={{ border: '1px solid var(--border-strong)' }}
          >
            <span className="absolute -top-0.5 text-[7px] font-bold">N</span>
            <span className="absolute -bottom-0.5 text-[7px]" style={{ color: 'var(--text-muted)' }}>S</span>
            <span className="absolute left-0.5 text-[7px]" style={{ color: 'var(--text-muted)' }}>W</span>
            <span className="absolute right-0.5 text-[7px]" style={{ color: 'var(--text-muted)' }}>E</span>
            <div
              style={{
                transform: `rotate(${(windDeg + 180) % 360}deg)`,
                transition: 'transform 0.4s ease',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L17 19L12 15.5L7 19L12 2Z" fill="currentColor" />
              </svg>
            </div>
          </div>
          <div className="text-[10px] font-bold mt-1">
            {windMs.toFixed(1)} m/s
          </div>
        </div>

        {/* Click hint */}
        <div
          className="absolute bottom-3 left-3 z-[400] px-2 py-1 rounded-[2px] text-[9px] uppercase tracking-wider pointer-events-none no-print"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-secondary)',
          }}
        >
          {plannerActive
            ? `kliknij mapę · tryb: ${toolButtons.find((t) => t.id === mapTool)?.label}`
            : 'kliknij mapę, aby zmienić lokalizację'}
        </div>
      </div>

      {/* Compact Interactive Legend / DRA Type Filters */}
      <div
        className="px-3 py-1.5 flex flex-wrap items-center gap-1 text-[9px] border-t"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        {ALL_DRA_TYPES.map((t) => {
          const active = enabledDraTypes.has(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggleDraType(t)}
              title={`Pokaż/ukryj strefy ${t}`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] cursor-pointer transition"
              style={{
                opacity: active ? 1 : 0.3,
                background: active ? 'var(--bg-surface-2)' : 'transparent',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="w-2 h-2 inline-block"
                style={{ background: DRA_ZONE_META[t].color }}
              />
              {t}
            </button>
          );
        })}
        <span className="inline-flex items-center gap-1 ml-1" style={{ color: 'var(--text-muted)' }}>
          <span
            className="w-2 h-2 rounded-full inline-block"
            style={{ border: '1px dashed var(--text-muted)' }}
          />
          VLOS 500m
        </span>
        <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
          <span
            className="w-2 h-2 rounded-full inline-block"
            style={{ border: '1px solid var(--text-primary)' }}
          />
          RTH {(rangeBudget.weatherAdjustedMaxRangeM / 1000).toFixed(2)}km
        </span>
        <span className="ml-auto" style={{ color: 'var(--text-muted)' }}>
          widok: {renderedZoneCount}/{zones.length}
        </span>
      </div>
    </div>
  );
}
