import React, { useMemo, useRef, useState } from 'react';
import {
  GeoPermissibleObjects,
  geoGraticule10,
  geoInterpolate,
  geoNaturalEarth1,
  geoPath,
} from 'd3-geo';
import { Lock, Maximize2, Unlock, ZoomIn, ZoomOut } from 'lucide-react';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { DisruptionRecord, GraphData, GraphNode } from '../types/atmograph';

interface GeoPoint {
  lat: number;
  lon: number;
}

// Strictly limited to the 5 project countries and their maritime ports
const PROJECT_COUNTRY_META: Record<
  string,
  { isoNumeric: string; code: string; label: string; center: GeoPoint; port: GeoPoint }
> = {
  india: {
    isoNumeric: '356',
    code: 'IND',
    label: 'India',
    center: { lat: 21.15, lon: 79.09 },
    port: { lat: 18.95, lon: 72.88 },
  },
  china: {
    isoNumeric: '156',
    code: 'CHN',
    label: 'China',
    center: { lat: 35.86, lon: 104.19 },
    port: { lat: 31.23, lon: 121.47 },
  },
  germany: {
    isoNumeric: '276',
    code: 'DEU',
    label: 'Germany',
    center: { lat: 51.16, lon: 10.45 },
    port: { lat: 53.55, lon: 9.99 },
  },
  'united states': {
    isoNumeric: '840',
    code: 'USA',
    label: 'United States',
    center: { lat: 39.5, lon: -98.35 },
    port: { lat: 33.74, lon: -118.26 },
  },
  usa: {
    isoNumeric: '840',
    code: 'USA',
    label: 'United States',
    center: { lat: 39.5, lon: -98.35 },
    port: { lat: 33.74, lon: -118.26 },
  },
  japan: {
    isoNumeric: '392',
    code: 'JPN',
    label: 'Japan',
    center: { lat: 36.2, lon: 138.25 },
    port: { lat: 35.44, lon: 139.64 },
  },
};

const PROJECT_ISO_SET = new Set(['356', '156', '276', '840', '392']);

const ISO_TO_COUNTRY_KEY: Record<string, string> = {
  '356': 'india',
  '156': 'china',
  '276': 'germany',
  '840': 'united states',
  '392': 'japan',
};

function resolveNodeCoords(node: GraphNode): GeoPoint | null {
  const propLat =
    typeof node.properties.lat === 'number'
      ? node.properties.lat
      : typeof node.properties.latitude === 'number'
      ? node.properties.latitude
      : null;
  const propLon =
    typeof node.properties.lon === 'number'
      ? node.properties.lon
      : typeof node.properties.lng === 'number'
      ? node.properties.lng
      : typeof node.properties.longitude === 'number'
      ? node.properties.longitude
      : null;

  if (propLat !== null && propLon !== null) {
    return { lat: propLat, lon: propLon };
  }

  const label = node.label.trim().toLowerCase();
  const idLower = node.id.trim().toLowerCase();
  const countryIdProp = String(node.properties.country_id ?? '').trim().toLowerCase();
  const portIdProp = String(node.properties.port_id ?? '').trim().toLowerCase();

  const matchByKey = (key: string): GeoPoint | null => {
    const meta = PROJECT_COUNTRY_META[key];
    if (!meta) return null;
    return node.category === 'Port' ? meta.port : meta.center;
  };

  if (PROJECT_COUNTRY_META[label]) return matchByKey(label);
  if (label.includes('india') || countryIdProp === 'ind' || portIdProp.includes('ind') || idLower.includes(':ind') || idLower.includes('port_ind')) {
    return matchByKey('india');
  }
  if (label.includes('china') || countryIdProp === 'chn' || portIdProp.includes('chn') || idLower.includes(':chn') || idLower.includes('port_chn')) {
    return matchByKey('china');
  }
  if (label.includes('germany') || countryIdProp === 'deu' || portIdProp.includes('deu') || idLower.includes(':deu') || idLower.includes('port_deu')) {
    return matchByKey('germany');
  }
  if (
    label.includes('united states') ||
    label === 'usa' ||
    countryIdProp === 'usa' ||
    portIdProp.includes('usa') ||
    idLower.includes(':usa') ||
    idLower.includes('port_usa')
  ) {
    return matchByKey('united states');
  }
  if (label.includes('japan') || countryIdProp === 'jpn' || portIdProp.includes('jpn') || idLower.includes(':jpn') || idLower.includes('port_jpn')) {
    return matchByKey('japan');
  }

  return null;
}

const SVG_WIDTH = 900;
const SVG_HEIGHT = 460;

interface RiskWorldMapProps {
  graphData: GraphData;
  disruptions: DisruptionRecord[];
  selectedNodeId?: string | null;
  highlightedNodeIds?: string[];
  onSelectNode: (nodeId: string) => void;
  heightClassName?: string;
}

export const RiskWorldMap: React.FC<RiskWorldMapProps> = ({
  graphData,
  disruptions,
  selectedNodeId = null,
  highlightedNodeIds = [],
  onSelectNode,
  heightClassName = 'h-[360px]',
}) => {
  const { theme } = useAtmoGraphStore();
  const isDark = theme === 'dark';

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [wheelZoomEnabled, setWheelZoomEnabled] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const worldGeo = useMemo(() => {
    const fc = feature(
      worldAtlas as unknown as Parameters<typeof feature>[0],
      (worldAtlas as unknown as { objects: { countries: Parameters<typeof feature>[1] } }).objects.countries
    ) as unknown as {
      type: 'FeatureCollection';
      features: Array<{
        type: 'Feature';
        id?: string | number;
        properties?: { name?: string };
        geometry: GeoJSON.Geometry;
      }>;
    };

    const projection = geoNaturalEarth1()
      .scale(162)
      .translate([SVG_WIDTH / 2, SVG_HEIGHT / 2 + 12]);
    const pathGenerator = geoPath(projection);
    const graticulePath = pathGenerator(geoGraticule10()) ?? '';

    const countryPaths = fc.features.map((feat) => {
      const iso = String(feat.id ?? '').padStart(3, '0');
      return {
        iso,
        name: feat.properties?.name ?? iso,
        isProjectCountry: PROJECT_ISO_SET.has(iso),
        d: pathGenerator(feat as unknown as GeoPermissibleObjects) ?? '',
      };
    });

    return { projection, pathGenerator, graticulePath, countryPaths };
  }, []);

  const affectedIdSet = useMemo(() => {
    const set = new Set<string>();
    disruptions.forEach((d) => {
      d.affectedNodeIds.forEach((id) => set.add(id));
    });
    return set;
  }, [disruptions]);

  const highlightedSet = useMemo(() => new Set(highlightedNodeIds), [highlightedNodeIds]);

  const { plottedCountries, plottedPorts, plottedRoutes } = useMemo(() => {
    const countries: Array<{ node: GraphNode; coords: GeoPoint; xy: [number, number]; affected: boolean; iso: string; code: string }> = [];
    const ports: Array<{ node: GraphNode; coords: GeoPoint; xy: [number, number]; affected: boolean }> = [];
    const portCoordsById = new Map<string, { node: GraphNode; coords: GeoPoint; affected: boolean }>();

    graphData.nodes.forEach((node) => {
      if (node.category !== 'Country' && node.category !== 'Port') return;
      const coords = resolveNodeCoords(node);
      if (!coords) return;
      const projected = worldGeo.projection([coords.lon, coords.lat]);
      if (!projected) return;
      const affected = affectedIdSet.has(node.id);

      if (node.category === 'Country') {
        const key = node.label.trim().toLowerCase();
        const meta =
          PROJECT_COUNTRY_META[key] ??
          Object.values(PROJECT_COUNTRY_META).find(
            (m) =>
              m.code.toLowerCase() === String(node.properties.country_id ?? '').trim().toLowerCase() ||
              node.id.toLowerCase().includes(m.code.toLowerCase())
          );
        countries.push({
          node,
          coords,
          xy: [projected[0], projected[1]],
          affected,
          iso: meta?.isoNumeric ?? '',
          code: meta?.code ?? node.label.slice(0, 3).toUpperCase(),
        });
      } else {
        ports.push({
          node,
          coords,
          xy: [projected[0], projected[1]],
          affected,
        });
        portCoordsById.set(node.id, { node, coords, affected });
      }
    });

    // Build real curved great-circle shipping routes connecting FROM_PORT -> TO_PORT
    const routeNodes = graphData.nodes.filter((n) => n.category === 'ShippingRoute');
    const routes: Array<{
      node: GraphNode;
      pathD: string;
      midXY: [number, number];
      affected: boolean;
      fromLabel: string;
      toLabel: string;
    }> = [];

    routeNodes.forEach((routeNode) => {
      let fromPortId: string | null = null;
      let toPortId: string | null = null;

      graphData.edges.forEach((edge) => {
        const rel = edge.type.toUpperCase();
        if (rel === 'FROM_PORT') {
          if (edge.target === routeNode.id && portCoordsById.has(edge.source)) {
            fromPortId = edge.source;
          } else if (edge.source === routeNode.id && portCoordsById.has(edge.target)) {
            fromPortId = edge.target;
          }
        } else if (rel === 'TO_PORT') {
          if (edge.source === routeNode.id && portCoordsById.has(edge.target)) {
            toPortId = edge.target;
          } else if (edge.target === routeNode.id && portCoordsById.has(edge.source)) {
            toPortId = edge.source;
          }
        }
      });

      if (!fromPortId || !toPortId) return;
      const from = portCoordsById.get(fromPortId);
      const to = portCoordsById.get(toPortId);
      if (!from || !to) return;

      const geoLine: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [from.coords.lon, from.coords.lat],
            [to.coords.lon, to.coords.lat],
          ],
        },
      };

      const pathD = worldGeo.pathGenerator(geoLine as unknown as GeoPermissibleObjects) ?? '';
      const midLonLat = geoInterpolate(
        [from.coords.lon, from.coords.lat],
        [to.coords.lon, to.coords.lat]
      )(0.5);
      const midXY = worldGeo.projection(midLonLat);
      if (!pathD || !midXY) return;

      routes.push({
        node: routeNode,
        pathD,
        midXY: [midXY[0], midXY[1]],
        affected: affectedIdSet.has(routeNode.id) || from.affected || to.affected,
        fromLabel: from.node.label,
        toLabel: to.node.label,
      });
    });

    return { plottedCountries: countries, plottedPorts: ports, plottedRoutes: routes };
  }, [graphData, affectedIdSet, worldGeo]);

  const countryByIso = useMemo(() => {
    const map = new Map<string, (typeof plottedCountries)[number]>();
    plottedCountries.forEach((c) => {
      if (c.iso) map.set(c.iso, c);
    });
    return map;
  }, [plottedCountries]);

  const activeNodeInfo = useMemo(() => {
    const targetId = hoveredNodeId ?? selectedNodeId;
    if (!targetId) return null;
    const c = plottedCountries.find((x) => x.node.id === targetId);
    if (c) return { node: c.node, affected: c.affected, subtitle: `Country (${c.code})` };
    const p = plottedPorts.find((x) => x.node.id === targetId);
    if (p) return { node: p.node, affected: p.affected, subtitle: 'Maritime Port' };
    const r = plottedRoutes.find((x) => x.node.id === targetId);
    if (r) return { node: r.node, affected: r.affected, subtitle: `${r.fromLabel} → ${r.toLabel}` };
    return null;
  }, [hoveredNodeId, selectedNodeId, plottedCountries, plottedPorts, plottedRoutes]);

  const handleZoomIn = () => setZoom((z) => Math.min(3.5, Number((z + 0.45).toFixed(2))));
  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(1, Number((z - 0.45).toFixed(2)));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };
  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!wheelZoomEnabled) {
      // Explicitly do NOT preventDefault so scrolling the page over the map works naturally
      return;
    }
    e.preventDefault();
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (zoom <= 1) return;
    if ((e.target as HTMLElement)?.closest('[data-map-node="true"]')) return;
    setIsDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({
      x: Math.max(-280, Math.min(280, dragOriginRef.current.panX + dx)),
      y: Math.max(-160, Math.min(160, dragOriginRef.current.panY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    dragOriginRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const transformStyle = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    transformOrigin: 'center center',
  };

  const ctrlBtnCls =
    'inline-flex items-center justify-center border border-black/15 bg-white/75 backdrop-blur-md p-1.5 font-mono text-[11px] text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white dark:hover:text-[#010101]';

  return (
    <div
      onWheel={handleWheel}
      data-testid="real-world-map"
      className="relative w-full overflow-hidden rounded-none border border-black/15 bg-white/65 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.06)] dark:border-white/20 dark:bg-[#0b0e14]/75 dark:shadow-[0_16px_42px_rgba(0,0,0,0.45)]"
    >
      {/* Subtle atmospheric oceanic glass glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(ellipse at 25% 35%, rgba(148, 163, 184, 0.12), transparent 55%), radial-gradient(ellipse at 78% 60%, rgba(100, 116, 139, 0.12), transparent 55%)'
            : 'radial-gradient(ellipse at 25% 35%, rgba(148, 163, 184, 0.18), transparent 55%), radial-gradient(ellipse at 78% 60%, rgba(203, 213, 225, 0.25), transparent 55%)',
        }}
      />

      {/* Frosted Glass Header Bar (Single-line compact to align flush with Neo4j Graph panel) */}
      <div className="relative z-10 flex min-h-[42px] items-center justify-between gap-2 border-b border-black/12 bg-white/75 px-3.5 py-2 backdrop-blur-md font-mono text-[11px] text-muted-foreground dark:border-white/15 dark:bg-black/55">
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          Real Geo-Map ({plottedCountries.length || 5} Countries · {plottedPorts.length} Ports · {plottedRoutes.length} Routes)
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setWheelZoomEnabled((v) => !v)}
            title={wheelZoomEnabled ? 'Lock mouse wheel so page scrolls normally' : 'Unlock mouse wheel zoom on map'}
            aria-pressed={wheelZoomEnabled}
            className={`${ctrlBtnCls} gap-1 px-2 py-1`}
          >
            {wheelZoomEnabled ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            <span>{wheelZoomEnabled ? 'Zoom: On' : 'Scroll Safe'}</span>
          </button>
          <button type="button" onClick={handleZoomIn} aria-label="Zoom in map" className={ctrlBtnCls}>
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={handleZoomOut} aria-label="Zoom out map" className={ctrlBtnCls}>
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={handleReset} aria-label="Reset map view" className={ctrlBtnCls}>
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Real Natural Earth SVG Cartography Viewport */}
      <div className={`relative w-full overflow-hidden ${heightClassName}`}>
        {/* Floating Frosted Glass Legend Strip */}
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 hidden sm:flex items-center gap-3 border border-black/12 bg-white/70 px-2.5 py-1 font-mono text-[10px] text-muted-foreground backdrop-blur-md dark:border-white/15 dark:bg-black/50">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 bg-red-600 dark:bg-red-500" aria-hidden="true" />
            <span>Disrupted</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 bg-neutral-900 dark:bg-white" aria-hidden="true" />
            <span>Project Country</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rotate-45 border border-neutral-700 bg-neutral-400 dark:border-white/70 dark:bg-neutral-300" aria-hidden="true" />
            <span>Port</span>
          </span>
        </div>
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={transformStyle}
          className={`h-full w-full transition-transform duration-150 ease-out ${
            zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
          role="img"
          aria-label="Real world supply chain geographic map covering India, China, Germany, United States, and Japan"
        >
          {/* Lat/Lon Graticule */}
          <path
            d={worldGeo.graticulePath}
            fill="none"
            stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}
            strokeWidth="0.6"
            strokeDasharray="2 3"
          />

          {/* Real World Country Boundaries */}
          <g>
            {worldGeo.countryPaths.map((c, idx) => {
              const mappedCountry = countryByIso.get(c.iso);
              const isSelected = mappedCountry && mappedCountry.node.id === selectedNodeId;
              const isHighlighted = mappedCountry && highlightedSet.has(mappedCountry.node.id);
              const isAffected = mappedCountry?.affected ?? false;

              let fill = isDark ? 'rgba(255, 255, 255, 0.055)' : 'rgba(15, 23, 42, 0.065)';
              let stroke = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.16)';
              let strokeWidth = 0.55;

              if (c.isProjectCountry) {
                if (isAffected) {
                  fill = isDark ? 'rgba(239, 68, 68, 0.24)' : 'rgba(220, 38, 38, 0.16)';
                  stroke = isDark ? '#ef4444' : '#dc2626';
                  strokeWidth = 1.25;
                } else if (isSelected || isHighlighted) {
                  fill = isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(10, 10, 10, 0.22)';
                  stroke = isDark ? '#ffffff' : '#0a0a0a';
                  strokeWidth = 1.4;
                } else {
                  fill = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.15)';
                  stroke = isDark ? 'rgba(255, 255, 255, 0.55)' : 'rgba(10, 10, 10, 0.52)';
                  strokeWidth = 1.05;
                }
              }

              const fallbackCountryKey = ISO_TO_COUNTRY_KEY[c.iso];

              return (
                <path
                  key={`${c.iso}-${idx}`}
                  d={c.d}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  data-map-node={mappedCountry ? 'true' : undefined}
                  className={mappedCountry ? 'cursor-pointer transition-colors duration-150' : undefined}
                  onMouseEnter={() => {
                    if (mappedCountry) setHoveredNodeId(mappedCountry.node.id);
                  }}
                  onMouseLeave={() => {
                    if (mappedCountry) setHoveredNodeId(null);
                  }}
                  onClick={() => {
                    if (mappedCountry) {
                      onSelectNode(mappedCountry.node.id);
                    } else if (fallbackCountryKey) {
                      const found = plottedCountries.find(
                        (pc) => pc.node.label.trim().toLowerCase() === fallbackCountryKey
                      );
                      if (found) onSelectNode(found.node.id);
                    }
                  }}
                />
              );
            })}
          </g>

          {/* Curved Great-Circle Maritime Shipping Routes */}
          <g>
            {plottedRoutes.map((route) => {
              const isSelected = route.node.id === selectedNodeId;
              const isHovered = route.node.id === hoveredNodeId;
              const strokeColor = route.affected
                ? isDark
                  ? '#ef4444'
                  : '#dc2626'
                : isSelected || isHovered
                ? isDark
                  ? '#ffffff'
                  : '#0a0a0a'
                : isDark
                ? 'rgba(226, 232, 240, 0.55)'
                : 'rgba(15, 23, 42, 0.45)';

              return (
                <g key={route.node.id}>
                  <path
                    d={route.pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSelected || isHovered ? 2.4 : route.affected ? 1.85 : 1.25}
                    strokeDasharray={route.affected ? '5 3' : '2 2'}
                    data-map-node="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNodeId(route.node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() => onSelectNode(route.node.id)}
                  />
                  {/* Clickable route midpoint square */}
                  <rect
                    x={route.midXY[0] - 3.2}
                    y={route.midXY[1] - 3.2}
                    width={6.4}
                    height={6.4}
                    fill={route.affected ? (isDark ? '#ef4444' : '#dc2626') : isDark ? '#0f172a' : '#ffffff'}
                    stroke={strokeColor}
                    strokeWidth={1.3}
                    data-map-node="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNodeId(route.node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() => onSelectNode(route.node.id)}
                  />
                </g>
              );
            })}
          </g>

          {/* 5 Project Country Anchors & Clean Typographic Labels */}
          {plottedCountries.map(({ node, xy, affected, code }) => {
            const isSelected = node.id === selectedNodeId || highlightedSet.has(node.id);
            return (
              <g
                key={node.id}
                transform={`translate(${xy[0]}, ${xy[1]})`}
                data-map-node="true"
                data-node-id={node.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={() => onSelectNode(node.id)}
              >
                {affected && (
                  <circle r="13" fill={isDark ? '#ef4444' : '#dc2626'} fillOpacity="0.22" />
                )}
                {isSelected && (
                  <circle
                    r="10"
                    fill="none"
                    stroke={isDark ? '#ffffff' : '#0a0a0a'}
                    strokeWidth="1.4"
                  />
                )}
                <circle
                  r={4.2}
                  fill={affected ? (isDark ? '#ef4444' : '#dc2626') : isDark ? '#ffffff' : '#0a0a0a'}
                  stroke={isDark ? '#0b0e14' : '#ffffff'}
                  strokeWidth="1.4"
                />
                <text
                  y={-8}
                  textAnchor="middle"
                  className="pointer-events-none select-none font-mono text-[9px] font-semibold"
                  fill={isDark ? '#f8fafc' : '#0f172a'}
                  stroke={isDark ? 'rgba(11,14,20,0.85)' : 'rgba(255,255,255,0.9)'}
                  strokeWidth="2.5"
                  paintOrder="stroke"
                >
                  {code}
                </text>
              </g>
            );
          })}

          {/* 5 Maritime Port Markers (Diamonds) */}
          {plottedPorts.map(({ node, xy, affected }) => {
            const isSelected = node.id === selectedNodeId || highlightedSet.has(node.id);
            const fill = affected
              ? isDark
                ? '#ef4444'
                : '#dc2626'
              : isDark
              ? '#e2e8f0'
              : '#334155';
            return (
              <g
                key={node.id}
                transform={`translate(${xy[0]}, ${xy[1]})`}
                data-map-node="true"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={() => onSelectNode(node.id)}
              >
                {affected && (
                  <rect
                    x="-8"
                    y="-8"
                    width="16"
                    height="16"
                    transform="rotate(45)"
                    fill={isDark ? '#ef4444' : '#dc2626'}
                    fillOpacity="0.24"
                  />
                )}
                <rect
                  x={isSelected ? '-5.5' : '-4.2'}
                  y={isSelected ? '-5.5' : '-4.2'}
                  width={isSelected ? '11' : '8.4'}
                  height={isSelected ? '11' : '8.4'}
                  transform="rotate(45)"
                  fill={fill}
                  stroke={isDark ? '#0b0e14' : '#ffffff'}
                  strokeWidth="1.4"
                />
              </g>
            );
          })}
        </svg>

        {plottedCountries.length === 0 && plottedPorts.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/75 backdrop-blur-md px-6 text-center dark:bg-[#0b0e14]/75">
            <p className="max-w-md text-xs text-muted-foreground">
              No geo-locatable nodes loaded yet. Connect FastAPI or enable Synthetic Preview to visualize India, China, Germany, United States, and Japan.
            </p>
          </div>
        )}

        {/* Frosted Glass Floating Hover / Selection HUD */}
        {activeNodeInfo && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-none border border-black/20 bg-white/80 px-3.5 py-2.5 text-xs backdrop-blur-xl shadow-lg dark:border-white/25 dark:bg-[#0f131a]/82">
            <div className="font-semibold text-foreground">{activeNodeInfo.node.label}</div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              {activeNodeInfo.subtitle} · {activeNodeInfo.affected ? 'Active Disruption Linked' : 'Nominal'}
            </div>
          </div>
        )}

        {/* Bottom-right Subtle Scroll Hint */}
        <div className="pointer-events-none absolute bottom-2.5 right-3 z-10 font-mono text-[10px] text-muted-foreground/85">
          {zoom > 1 ? `Zoom ${zoom.toFixed(1)}× · Drag to pan` : 'India · China · Germany · United States · Japan'}
        </div>
      </div>
    </div>
  );
};
