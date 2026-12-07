// Staff accounts: who can do what in the admin panel. Shared by the server (which
// enforces it on every admin endpoint) and the admin screens (which only hide
// what a person cannot use).
//
// A staff member has a role (a starting set of permissions, and a title) and
// their own list of permissions, which an admin can widen or narrow per person.
// Owners always have everything; an account marked admin before roles existed
// counts as an owner.

const T = (en, es) => ({ en, es });

export const PERMISSIONS = [
    { key: 'users_view', label: T('See users and their details', 'Ver usuarios y sus datos') },
    { key: 'users_manage', label: T('Edit, create and suspend users', 'Editar, crear y suspender usuarios') },
    { key: 'signups', label: T('Approve sign-ups without a cédula', 'Aprobar registros sin cédula') },
    { key: 'items_view', label: T('See all listings', 'Ver todas las publicaciones') },
    { key: 'items_manage', label: T('Edit and delete listings', 'Editar y eliminar publicaciones') },
    { key: 'orders_view', label: T('See orders and overdue reviews', 'Ver pedidos y revisiones vencidas') },
    { key: 'claims', label: T('Resolve claims and release escrow', 'Resolver reclamos y liberar depósitos') },
    { key: 'reports', label: T('Handle reports and remove reviews', 'Atender denuncias y quitar reseñas') },
    { key: 'messages', label: T('Message users as Subasti', 'Escribir a usuarios como Subasti') },
    { key: 'sinpe', label: T('Confirm SINPE Móvil payments', 'Confirmar pagos SINPE Móvil') },
    { key: 'payouts', label: T('Pay sellers and make refunds', 'Pagar a vendedores y hacer reembolsos') },
    { key: 'analytics', label: T('See analytics and sales figures', 'Ver analíticas y cifras de ventas') },
    { key: 'settings', label: T('Change site settings (commission, SINPE number, WhatsApp)', 'Cambiar ajustes del sitio (comisión, número SINPE, WhatsApp)') },
    { key: 'staff', label: T('Manage staff accounts and their permissions', 'Administrar cuentas del personal y sus permisos') },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
const ALL = PERMISSION_KEYS;

export const ROLES = [
    {
        key: 'owner',
        label: T('Owner', 'Propietario'),
        about: T('Everything, always. Only an owner can add or change owners.', 'Todo, siempre. Solo un propietario puede agregar o cambiar propietarios.'),
        permissions: ALL,
    },
    {
        key: 'operations_director',
        label: T('Operations director', 'Director de operaciones'),
        about: T('Runs the day to day: every area, including staff.', 'Dirige el día a día: todas las áreas, incluido el personal.'),
        permissions: ALL,
    },
    {
        key: 'customer_service',
        label: T('Customer service', 'Servicio al cliente'),
        about: T('Answers buyers and sellers: looks up users, listings and orders, approves sign-ups and writes to users.', 'Atiende a compradores y vendedores: consulta usuarios, publicaciones y pedidos, aprueba registros y escribe a usuarios.'),
        permissions: ['users_view', 'signups', 'items_view', 'orders_view', 'messages'],
    },
    {
        key: 'complaints',
        label: T('Complaints', 'Reclamos'),
        about: T('Resolves claims and reports: can release escrow, remove listings and reviews.', 'Resuelve reclamos y denuncias: puede liberar depósitos y quitar publicaciones y reseñas.'),
        permissions: ['users_view', 'items_view', 'items_manage', 'orders_view', 'claims', 'reports', 'messages'],
    },
    {
        key: 'accounting',
        label: T('Accounting', 'Contabilidad'),
        about: T('Money: confirms SINPE payments, pays sellers and refunds, sees the figures.', 'Dinero: confirma pagos SINPE, paga a vendedores y reembolsos, ve las cifras.'),
        permissions: ['users_view', 'orders_view', 'sinpe', 'payouts', 'analytics'],
    },
    {
        key: 'sales',
        label: T('Sales', 'Ventas'),
        about: T('Grows the marketplace: sees users, listings and analytics, and writes to sellers.', 'Hace crecer el mercado: ve usuarios, publicaciones y analíticas, y escribe a vendedores.'),
        permissions: ['users_view', 'items_view', 'analytics', 'messages'],
    },
    {
        key: 'custom',
        label: T('Custom', 'Personalizado'),
        about: T('Only the permissions ticked below.', 'Solo los permisos marcados abajo.'),
        permissions: [],
    },
];

export const ROLE_KEYS = ROLES.map((r) => r.key);
export const roleByKey = (key) => ROLES.find((r) => r.key === key) || null;

// The role of a staff account (null for everyone else). An admin from before
// roles existed is an owner.
export function staffRoleOf(user) {
    if (!user) return null;
    const isAdmin = user.isAdmin ?? user.is_admin;
    if (!isAdmin) return null;
    const role = user.staffRole ?? user.staff_role;
    return ROLE_KEYS.includes(role) ? role : 'owner';
}

// Every permission a person has. Works with a database row or a user object.
export function permissionsOf(user) {
    const role = staffRoleOf(user);
    if (!role) return [];
    if (role === 'owner') return ALL;
    const own = user.permissions ?? user.staff_permissions;
    return Array.isArray(own) ? own.filter((p) => PERMISSION_KEYS.includes(p)) : [];
}

export const can = (user, permission) => permissionsOf(user).includes(permission);
