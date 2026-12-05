// How the screen's module/column boxes read the server's permissions. A box with no server permission stays empty.
const MAP = {
  enquiries: { view: ['lead:read'], create: ['lead:write'], edit: ['lead:write'] },
  demos: { view: ['demo:read'], create: ['demo:write'], edit: ['demo:write'] },
  students: { view: ['customer:read'], create: ['customer:write'], edit: ['customer:write'] },
  parents: { view: ['customer:read'], create: ['customer:write'], edit: ['customer:write'] },
  coaches: { view: ['coach:read'], create: ['coach:write'], edit: ['coach:write'] },
  programs: { view: ['schedule:read'], create: ['master:write'], edit: ['master:write', 'session:plan'] },
  locations: { create: ['master:write'], edit: ['master:write'] },
  attendance: { view: ['attendance:read'], create: ['attendance:mark'], edit: ['attendance:override'] },
  payments: {},
  equipment: { view: ['equipment:master', 'equipment_request:create', 'equipment_request:review'], create: ['equipment:master', 'equipment_request:create'], edit: ['equipment:master', 'equipment_request:review'] },
  reports: { view: ['bi:read'] },
  settings: { view: ['audit:read'], edit: ['user:manage', 'legal:publish'] },
};

const ROLE_OF = { admin: 'ADMIN', super_coach: 'SUPER_COACH', coach: 'COACH', parent: 'PARENT' };

export function toPermissionMatrix(grants) {
  return Object.fromEntries(
    Object.entries(ROLE_OF).map(([key, role]) => {
      const held = new Set(grants.filter((g) => g.role === role).map((g) => g.permission));
      const modules = Object.fromEntries(
        Object.entries(MAP).map(([module, columns]) => {
          const has = (column) => (columns[column] || []).some((p) => held.has(p));
          return [module, { view: has('view'), create: has('create'), edit: has('edit'), delete: false, export: false }];
        }),
      );
      modules.dashboard = { view: held.size > 0, create: false, edit: false, delete: false, export: false };
      modules.locations.view = held.size > 0;
      return [key, modules];
    }),
  );
}
