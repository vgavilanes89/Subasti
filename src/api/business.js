// The signed-in person's business account. Errors carry the server's code as their message.
const post = async (body) => {
    const res = await fetch('/api/business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'REQUEST_FAILED');
    return data;
};

export const fetchBusiness = async () => {
    const res = await fetch('/api/business');
    if (!res.ok) throw new Error('REQUEST_FAILED');
    return (await res.json()).business;
};

// What the company registry says about a cédula jurídica: { cedulaJuridica, legalName, token }.
export const lookupBusiness = (cedulaJuridica) => post({ action: 'lookup', cedulaJuridica });
export const saveBusiness = (fields) => post({ action: 'save', ...fields }).then((data) => data.business);
export const removeBusiness = () => post({ action: 'remove' });
