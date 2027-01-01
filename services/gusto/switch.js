/**
 * GUSTO_ENABLED=off turns payroll through Gusto off on this server. It is on by default, so existing setups and the
 * tests keep working. When it is off, every Gusto payroll route answers 503 with code `gusto_off` before it can call
 * Gusto, and the background Gusto jobs do not start (see routes/us-gusto.js).
 */
function enabled(env = process.env) {
    return String(env.GUSTO_ENABLED || 'on').trim().toLowerCase() !== 'off';
}

function guard(req, res, next) {
    if (enabled()) return next();
    return res.status(503).json({
        success: false,
        code: 'gusto_off',
        error: 'Payroll through Gusto is not available on this server.'
    });
}

module.exports = { enabled, guard };
