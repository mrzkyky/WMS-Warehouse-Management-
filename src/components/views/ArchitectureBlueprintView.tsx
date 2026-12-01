import React from 'react';
import { ARCHITECTURE_SPEC } from '../../lib/architectureSpec';

export const ArchitectureBlueprintView: React.FC = () => {
  return (
    <div className="space-y-6">
      {/* 1. System Architecture */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-base font-bold text-slate-900">
          01. System Architecture &amp; Security Boundaries
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Arsitektur tiga lapis untuk operasional multi-cabang skala nasional melalui web dan mobile PWA.
        </p>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          {ARCHITECTURE_SPEC.layers.map((layer) => (
            <div key={layer.name} className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <h3 className="text-xs font-semibold text-[#0F4C81]">{layer.name}</h3>
              <p className="mt-1 font-mono text-[11px] text-slate-500">{layer.tech}</p>
              <p className="mt-2 text-xs text-slate-700 leading-relaxed">{layer.details}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Database ERD */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-base font-bold text-slate-900">
          02. Database Entity Relationship Blueprint (31 Core Entities)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Pemetaan entitas relasional nasional dan koleksi Firestore aktif dengan integritas ledger non-negatif.
        </p>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ARCHITECTURE_SPEC.erdGroups.map((grp) => (
            <div key={grp.domain} className="p-4 border border-slate-200 rounded-lg">
              <h3 className="text-xs font-semibold text-slate-900">{grp.domain}</h3>
              <p className="mt-1.5 font-mono text-[11px] text-[#0F4C81] leading-relaxed">
                {grp.tables.join(' · ')}
              </p>
              <p className="mt-2 text-xs text-slate-600">{grp.notes}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Project Directory & 4. Design System */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-slate-900">
            03. Modular Project Directory Structure
          </h2>
          <ul className="mt-3 space-y-2 text-xs text-slate-700">
            {ARCHITECTURE_SPEC.directoryStructure.map((item) => (
              <li key={item} className="py-1.5 border-b border-slate-100 last:border-0 font-mono text-[11px]">
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            04. UI/UX &amp; Enterprise Design System
          </h2>
          <div className="space-y-3 text-xs">
            <div>
              <div className="font-semibold text-slate-800">Color Distribution (60-30-10)</div>
              <p className="mt-0.5 text-slate-600">{ARCHITECTURE_SPEC.designSystem.palette}</p>
            </div>
            <div>
              <div className="font-semibold text-slate-800">Typography &amp; Tabular Discipline</div>
              <p className="mt-0.5 text-slate-600">{ARCHITECTURE_SPEC.designSystem.typography}</p>
            </div>
            <div>
              <div className="font-semibold text-slate-800">Layout &amp; Ergonomics Rules</div>
              <p className="mt-0.5 text-slate-600">{ARCHITECTURE_SPEC.designSystem.rules}</p>
            </div>
          </div>
        </section>
      </div>

      {/* 5. User Workflows & 6. API Contract */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-slate-900">
            05. Operational User Workflows
          </h2>
          <div className="mt-3 space-y-3">
            {ARCHITECTURE_SPEC.workflows.map((wf) => (
              <div key={wf.step} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="font-semibold text-slate-900">{wf.step}</div>
                <p className="mt-1 text-slate-600">{wf.flow}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-slate-900">
            06. API &amp; Collection Contract
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2 pr-3">Domain</th>
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2">Kontrak Layanan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ARCHITECTURE_SPEC.apiEndpoints.map((ep) => (
                  <tr key={ep.endpoint}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#0F4C81] whitespace-nowrap">
                      {ep.method}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-800">{ep.endpoint}</td>
                    <td className="py-2.5 text-slate-600">{ep.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 7. Development Roadmap */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-base font-bold text-slate-900">
          07. 7-Phase Development Roadmap
        </h2>
        <div className="mt-4 divide-y divide-slate-100">
          {ARCHITECTURE_SPEC.roadmap.map((r) => (
            <div key={r.phase} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-mono font-semibold text-[#0F4C81]">PHASE {r.phase}</span>
                <span className="mx-2 text-slate-300">·</span>
                <span className="font-semibold text-slate-900">{r.title}</span>
                <p className="mt-0.5 text-slate-600">{r.scope}</p>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold shrink-0 ${
                  r.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {r.status === 'ACTIVE' ? 'AKTIF (SELESAI DIIMPLEMENTASI)' : 'TERJADWAL'}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
