import React from 'react';

// Job title, department, start date and internal notes for a staff account.
// Used when creating one and when editing it in Admin → Staff.
export const EMPTY_STAFF_DETAILS = { jobTitle: '', department: '', startDate: '', notes: '' };

const StaffDetailsFields = ({ loc, value, onChange }) => {
    const L = loc === 'en' ? {
        jobTitle: 'Job title', department: 'Department', startDate: 'Start date', notes: 'Internal notes',
        notesHelp: 'Only people who manage staff can see this.',
    } : {
        jobTitle: 'Puesto', department: 'Departamento', startDate: 'Fecha de inicio', notes: 'Notas internas',
        notesHelp: 'Solo lo ven quienes administran al personal.',
    };
    const set = (name) => (e) => onChange({ ...value, [name]: e.target.value });
    const input = 'w-full p-2 border rounded-lg text-sm';
    const label = 'text-xs font-semibold text-gray-500 block mb-1';
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                    <label className={label}>{L.jobTitle}</label>
                    <input type="text" value={value.jobTitle} onChange={set('jobTitle')} maxLength={100} className={input} />
                </div>
                <div>
                    <label className={label}>{L.department}</label>
                    <input type="text" value={value.department} onChange={set('department')} maxLength={100} className={input} />
                </div>
            </div>
            <div>
                <label className={label}>{L.startDate}</label>
                <input type="date" value={value.startDate} onChange={set('startDate')} className={input} />
            </div>
            <div>
                <label className={label}>{L.notes}</label>
                <textarea value={value.notes} onChange={set('notes')} maxLength={2000} rows={3} className={input} />
                <p className="text-xs text-gray-400 mt-1">{L.notesHelp}</p>
            </div>
        </div>
    );
};

export default StaffDetailsFields;
