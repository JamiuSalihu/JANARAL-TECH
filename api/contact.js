const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RECIPIENT_EMAIL = process.env.RECIPIENT_EMAIL;
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'JANARAL Contact Bot <onboarding@resend.dev>';
const RESEND_API_URL = process.env.RESEND_API_URL || 'https://api.resend.com/emails';

function escapeHtml(value = '') {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { fullName, clearanceCode, email, divisionSelect, message } = req.body || {};

    if (!fullName || !clearanceCode || !email || !divisionSelect || !message) {
        return res.status(400).json({ error: 'All fields are required.' });
    }

    if (!RESEND_API_KEY || !RECIPIENT_EMAIL) {
        return res.status(500).json({ error: 'Email service is not configured.' });
    }

    try {
        const normalizedEmail = String(email).trim().toLowerCase();

        const response = await fetch(RESEND_API_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: FROM_EMAIL,
                to: [RECIPIENT_EMAIL],
                reply_to: normalizedEmail,
                subject: `New Strategic Contact: ${String(fullName).trim()} (${String(clearanceCode).trim()})`,
                html: `
                    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #0f172a; color: #ffffff; border-radius: 8px;">
                        <h2 style="color: #38bdf8;">New Strategic Contact Dispatch</h2>
                        <p>An encrypted transmission has been received from the landing page:</p>
                        <hr style="border-color: #334155;">
                        <p><strong>Officer Name:</strong> ${escapeHtml(fullName)}</p>
                        <p><strong>Clearance Tag:</strong> ${escapeHtml(clearanceCode)}</p>
                        <p><strong>Institutional Email:</strong> ${escapeHtml(normalizedEmail)}</p>
                        <p><strong>Target Division:</strong> ${escapeHtml(divisionSelect)}</p>
                        <p><strong>Proposal Brief:</strong><br>${escapeHtml(message).replace(/\n/g, '<br>')}</p>
                    </div>
                `
            })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            console.error('Resend API error:', response.status, data);
            return res.status(502).json({
                error: data.message || 'Failed to deliver notification email.'
            });
        }

        return res.status(200).json({
            success: true,
            id: data.id || null,
            message: 'Secure dispatch successfully transmitted!'
        });
    } catch (error) {
        console.error('Email handler error:', error);
        return res.status(500).json({ error: 'Internal server error. Please try again later.' });
    }
};