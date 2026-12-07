import React from 'react';
import { ROLES, PERMISSIONS, roleByKey, permissionsOf, staffRoleOf } from '../data/staffRoles';

// Pick a role, then fine-tune the permissions. `me` is the person giving access:
// they can only offer the owner role if they are an owner, and only tick
// permissions they have themselves (the server enforces the same).
const StaffRolePicker = ({ loc, me, role, permissions, onChange }) => {
    const lang = loc === 'en' ? 'en' : 'es';
    const mine = permissionsOf(me);
    const iAmOwner = staffRoleOf(me) === 'owner';
    const current = roleByKey(role);
    const fixed = role === 'owner' || role === 'operations_director';

    const pickRole = (key) => {
        const preset = roleByKey(key).permissions.filter((p) => mine.includes(p));
        onChange({ role: key, permissions: preset });
    };
    const toggle = (key) => {
        const next = permissions.includes(key) ? permissions.filter((p) => p !== key) : [...permissions, key];
        onChange({ role, permissions: next });
    };

    return (
        <div className="space-y-3">
            <div>
                <label className="text-xs font-semibold text-gray-500 block mb-1">{lang === 'en' ? 'Role' : 'Rol'}</label>
                <select value={role} onChange={(e) => pickRole(e.target.value)} className="w-full p-2 border rounded-lg text-sm">
                    {ROLES.filter((r) => r.key !== 'owner' || iAmOwner).map((r) => (
                        <option key={r.key} value={r.key}>{r.label[lang]}</option>
                    ))}
                </select>
                {current && <p className="text-xs text-gray-500 mt-1">{current.about[lang]}</p>}
            </div>
            <fieldset>
                <legend className="text-xs font-semibold text-gray-500 mb-1">{lang === 'en' ? 'Permissions' : 'Permisos'}</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {PERMISSIONS.map((p) => {
                        const unavailable = !mine.includes(p.key);
                        return (
                            <label key={p.key} className={`flex items-start gap-2 text-sm ${unavailable || fixed ? 'text-gray-400' : 'text-gray-700'}`}>
                                <input
                                    type="checkbox"
                                    className="mt-1"
                                    checked={fixed ? true : permissions.includes(p.key)}
                                    disabled={fixed || unavailable}
                                    onChange={() => toggle(p.key)}
                                />
                                <span>{p.label[lang]}</span>
                            </label>
                        );
                    })}
                </div>
                {fixed && <p className="text-xs text-gray-500 mt-1">{lang === 'en' ? 'This role always has every permission.' : 'Este rol siempre tiene todos los permisos.'}</p>}
            </fieldset>
        </div>
    );
};

export default StaffRolePicker;
