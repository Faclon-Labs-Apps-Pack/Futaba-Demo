// Role-based access: which pages and tabs each demo role can open. Used by the gateway and the React app.
export const ROLES = {
  planthead: { label: 'Production Head / Plant Head', home: '/exec', pages: ['exec', 'oee', 'quality', 'rework', 'weld', 'logbook', 'setup'], tabs: { quality: ['summary', 'log', 'journey'], rework: ['analytics', 'log'] } },
  operator: { label: 'Production Operator', home: '/logbook/entry', pages: ['oee', 'weld', 'logbook'], tabs: {} },
  qualitysupervisor: { label: 'Quality Supervisor', home: '/quality/summary', pages: ['quality', 'rework', 'logbook'], tabs: { quality: ['summary', 'log', 'journey'], rework: ['analytics', 'log'] } },
  qualityinspector: { label: 'Quality Inspector', home: '/quality/new', pages: ['quality', 'rework', 'logbook'], tabs: { quality: ['new', 'log', 'journey'], rework: ['entry', 'log'] } },
};
// Coarse gateway rules (services enforce finer rules per endpoint).
export const SERVICE_ACCESS = {
  auth: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'],
  master: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'],
  production: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'],
  quality: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'],
  logbook: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'],
  weld: ['planthead', 'operator'],
  insights: ['planthead', 'operator'],
};
