import React, { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckSquare,
  ChevronDown,
  Code2,
  Database,
  Eye,
  Globe,
  GraduationCap,
  Mail,
  Monitor,
  Palette,
  Search,
  Sparkles,
} from 'lucide-react';
import type { AgentProfile } from '../types/jarvis';

interface AgentPanelProps {
  agents: AgentProfile[];
}

const ICON_MAP: Record<AgentProfile['iconKey'], React.ComponentType<{ className?: string }>> = {
  sparkles: Sparkles,
  search: Search,
  book: BookOpen,
  mail: Mail,
  globe: Globe,
  check: CheckSquare,
  monitor: Monitor,
  eye: Eye,
  code: Code2,
  briefcase: Briefcase,
  database: Database,
  palette: Palette,
  graduation: GraduationCap,
};

export const AgentPanel: React.FC<AgentPanelProps> = ({ agents }) => {
  const [expandedId, setExpandedId] = useState<string | null>(agents[0]?.id ?? null);

  return (
    <div className="h-full overflow-y-auto bg-[#050507] px-6 py-8 md:px-10">
      <div className="mx-auto max-w-[1040px]">
        <header className="border-b border-white/[0.06] pb-6">
          <h1 className="text-[24px] font-medium tracking-[-0.02em] text-[#F2F2F5]">
            Agents
          </h1>
          <p className="mt-1.5 max-w-[70ch] text-[14px] text-[#8B8B96]">
            Coordinated centrally by JARVIS Core so you talk to one assistant. Specialists backed by OpenRouter run sequentially with a conflict guard; OS automation and camera vision remain awaiting native/opt-in integration.
          </p>
        </header>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {agents.map((agent) => {
            const Icon = ICON_MAP[agent.iconKey] ?? Sparkles;
            const expanded = expandedId === agent.id;
            const runtimeLabel =
              agent.status === 'Active'
                ? 'Live via OpenRouter'
                : agent.status === 'Local Ready'
                  ? 'Local Ready'
                  : 'Awaiting Integration';
            return (
              <div
                key={agent.id}
                className="flex flex-col rounded-2xl border border-white/[0.06] bg-[#0B0B0F] p-5 transition-colors hover:border-white/[0.11]"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#14141B] text-[#C4B5FD]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-medium text-[#F2F2F5]">
                        {agent.name}
                      </h2>
                      <div className="mt-0.5 text-[12px] text-[#6B6B76]">
                        {runtimeLabel}
                        {agent.currentTask ? ` · ${agent.currentTask}` : ''}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : agent.id)}
                    aria-expanded={expanded}
                    aria-label={`Toggle ${agent.name} history`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8B8B96] transition-colors hover:bg-white/[0.06] hover:text-[#F2F2F5]"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                <p className="mt-3.5 text-[13px] leading-relaxed text-[#8B8B96]">
                  {agent.description}
                </p>

                <div className="mt-3 text-[12px] text-[#5C5C66]">
                  Scope: <span className="text-[#A1A1AA]">{agent.plannedCapability}</span>
                </div>

                {expanded && (
                  <div className="mt-4 border-t border-white/[0.06] pt-3.5 space-y-2.5 animate-fade-in">
                    <div className="text-[11px] font-medium text-[#5C5C66]">
                      Activity history
                    </div>
                    {agent.history.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start justify-between gap-4 text-[12px]"
                      >
                        <span className="text-[#A1A1AA]">{entry.summary}</span>
                        <span className="shrink-0 text-[#5C5C66] tabular-nums">
                          {entry.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
