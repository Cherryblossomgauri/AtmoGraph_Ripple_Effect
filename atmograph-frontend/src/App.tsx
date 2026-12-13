/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppShell } from './components/AppShell';
import { AtmoGraphProvider, useAtmoGraphStore } from './hooks/useAtmoGraphStore';
import { DisruptionMonitorPage } from './pages/DisruptionMonitorPage';
import { EntitiesNetworkPage } from './pages/EntitiesNetworkPage';
import { GraphExplorerPage } from './pages/GraphExplorerPage';
import { ImpactPredictionPage } from './pages/ImpactPredictionPage';
import { NewsNlpAnalysisPage } from './pages/NewsNlpAnalysisPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReportsAnalyticsPage } from './pages/ReportsAnalyticsPage';
import { SettingsHealthPage } from './pages/SettingsHealthPage';

interface SectionBlockProps {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  withTopDivider?: boolean;
  children: React.ReactNode;
}

const SectionBlock: React.FC<SectionBlockProps> = ({
  id,
  eyebrow,
  title,
  subtitle,
  withTopDivider = false,
  children,
}) => (
  <section
    id={id}
    className={`scroll-mt-24 space-y-6 ${
      withTopDivider ? 'border-t border-black/15 pt-12 dark:border-white/15' : ''
    }`}
  >
    <header className="space-y-2">
      <div className="font-mono text-xs font-medium tracking-wider text-muted-foreground">
        {eyebrow}
      </div>
      <h1 className="text-3xl font-medium tracking-[-0.03em] leading-[1.1] text-foreground font-display sm:text-4xl lg:text-[42px]">
        {title}
      </h1>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
        {subtitle}
      </p>
    </header>
    {children}
  </section>
);

const ActiveWorkspace: React.FC = () => {
  const { activeTab } = useAtmoGraphStore();

  switch (activeTab) {
    case 'overview':
      return (
        <div className="space-y-12">
          <SectionBlock
            id="section-overview"
            eyebrow="01. Supply Chain Telemetry"
            title="Global Supply Chain Overview"
            subtitle="Live risk coverage, geo-located ports and trade corridors, recent disruptions timeline, and industry exposure."
          >
            <OverviewPage />
          </SectionBlock>

          <SectionBlock
            id="section-disruptions"
            eyebrow="02. Event Surveillance"
            title="Disruption Monitor & Event Taxonomy"
            subtitle="Filter active supply-chain disruptions by country, severity, target entity, and domain classification."
            withTopDivider
          >
            <DisruptionMonitorPage />
          </SectionBlock>
        </div>
      );

    case 'intelligence':
      return (
        <div className="space-y-12">
          <SectionBlock
            id="section-nlp"
            eyebrow="01. Language Intelligence"
            title="News & NLP Disruption Analysis"
            subtitle="Extract structured disruption events, severity spans, durations, and Neo4j graph node resolutions from text."
          >
            <NewsNlpAnalysisPage />
          </SectionBlock>

          <SectionBlock
            id="section-prediction"
            eyebrow="02. Graph Neural Network Inference"
            title="Ripple Effect & Impact Prediction"
            subtitle="Experimental GNN propagation forecasting across downstream industries, estimated delay windows, and model compatibility boundaries."
            withTopDivider
          >
            <ImpactPredictionPage />
          </SectionBlock>
        </div>
      );

    case 'network':
      return (
        <div className="space-y-12">
          <SectionBlock
            id="section-graph"
            eyebrow="01. Spatial & Knowledge Graph Topology"
            title="Supply Chain Geo-Map & Neo4j Graph"
            subtitle="Side-by-side glassmorphism geographic map for the five project countries (India, China, Germany, United States, Japan) paired with the interactive Neo4j topology."
          >
            <GraphExplorerPage />
          </SectionBlock>

          <SectionBlock
            id="section-entities"
            eyebrow="02. Graph Registry"
            title="Entities & Network Directory"
            subtitle="Searchable catalog of countries, ports, routes, industries, and disruption nodes synchronized from Neo4j."
            withTopDivider
          >
            <EntitiesNetworkPage />
          </SectionBlock>
        </div>
      );

    case 'reports':
      return (
        <div className="space-y-12">
          <SectionBlock
            id="section-reports"
            eyebrow="01. Intelligence Exports"
            title="Reports & Disruption Analytics"
            subtitle="Historical disruption trends, port and route vulnerability rankings, CSV/PDF exports, and evaluation caveats."
          >
            <ReportsAnalyticsPage />
          </SectionBlock>

          <SectionBlock
            id="section-health"
            eyebrow="02. Diagnostics & Configuration"
            title="Backend Settings & System Health"
            subtitle="FastAPI endpoint configuration, Neo4j connectivity diagnostics, data provenance, and async loader primitives."
            withTopDivider
          >
            <SettingsHealthPage />
          </SectionBlock>
        </div>
      );
  }
};

export default function App() {
  return (
    <AtmoGraphProvider>
      <AppShell>
        <ActiveWorkspace />
      </AppShell>
    </AtmoGraphProvider>
  );
}
