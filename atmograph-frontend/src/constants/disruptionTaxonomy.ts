export interface DisruptionCategoryGroup {
  id: string;
  label: string;
  description: string;
  events: string[];
}

export const DISRUPTION_TAXONOMY: DisruptionCategoryGroup[] = [
  {
    id: 'environmental',
    label: 'Environmental',
    description: 'Natural hazards and severe weather incidents affecting logistics corridors and industrial zones.',
    events: [
      'Flood',
      'Storm',
      'Earthquake',
      'Fire',
      'Tsunami',
      'Extreme Weather',
    ],
  },
  {
    id: 'port-logistics',
    label: 'Port and Logistics',
    description: 'Maritime, terminal, and freight movement bottlenecks along ports and shipping lanes.',
    events: [
      'Port Congestion',
      'Port Closure',
      'Shipping Route Blockage',
      'Vessel Delay',
      'Container Shortage',
      'Equipment Failure',
    ],
  },
  {
    id: 'industrial',
    label: 'Industrial',
    description: 'Manufacturing plant, energy, and material supply disruptions at production nodes.',
    events: [
      'Factory Shutdown',
      'Production Halt',
      'Raw Material Shortage',
      'Power Outage',
      'Machinery Failure',
      'Labor Shortage',
    ],
  },
  {
    id: 'political-trade',
    label: 'Political and Trade',
    description: 'Regulatory, geopolitical, labor action, and cross-border policy constraints.',
    events: [
      'Worker Strike',
      'Trade Restrictions',
      'Sanctions',
      'Political Unrest',
      'Border Closure',
    ],
  },
  {
    id: 'technology',
    label: 'Technology',
    description: 'Digital infrastructure, telecom, and operational control system outages.',
    events: [
      'Cyberattack',
      'Communication Failure',
      'Infrastructure Failure',
      'System Outage',
    ],
  },
];

export const ALL_DISRUPTION_CATEGORIES = DISRUPTION_TAXONOMY.map((g) => g.label);

export const ALL_DISRUPTION_EVENTS = DISRUPTION_TAXONOMY.flatMap((g) => g.events);

export interface ExampleNewsPrompt {
  id: string;
  title: string;
  tag: string;
  text: string;
}

export const EXAMPLE_NEWS_PROMPTS: ExampleNewsPrompt[] = [
  {
    id: 'japan-semiconductor',
    title: 'Japan Fab Shutdown',
    tag: 'Industrial · 5-Day Duration',
    text: 'A major factory shutdown in Japan is disrupting semiconductor exports through Japan Port for five days after a severe power outage halted wafer fabrication lines.',
  },
  {
    id: 'india-port-congestion',
    title: 'India Port Congestion',
    tag: 'Port & Logistics · Unknown Duration',
    text: 'Severe port congestion at India Port and delays along shipping corridor ROUTE_001 are slowing chemical and electronics shipments bound for China Port and Germany Port.',
  },
  {
    id: 'china-storm',
    title: 'China Port Storm Halt',
    tag: 'Environmental · High Severity',
    text: 'On March 14, a severe storm struck eastern China, causing temporary machinery shutdowns at manufacturing facilities and delaying semiconductor exports via China Port to United States Port for 72 hours.',
  },
  {
    id: 'germany-cyber-unsupported',
    title: 'Germany Terminal Outage',
    tag: 'Technology · Boundary Test',
    text: 'A coordinated cyberattack disrupted container scheduling systems at Germany Port, causing communication failures without a confirmed restoration timeline.',
  },
];
