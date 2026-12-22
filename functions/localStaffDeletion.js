import handler from '../api/delete-staff.js';
import manageStore from '../api/manage-store.js';

export async function localStaffDeletion(req, res, next) {
  const path = req.url?.split('?')[0];
  if (!['/api/delete-staff', '/api/manage-store'].includes(path)) return next();
  const reply = {
    setHeader: (name, value) => res.setHeader(name, value),
    status(code) { res.statusCode = code; return this; },
    json(value) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(value));
    },
  };
  try {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk.toString();
        if (body.length > 4096) return reply.status(413).json({ message: 'Request too large.' });
      }
      try { req.body = JSON.parse(body); }
      catch { return reply.status(400).json({ message: 'Invalid JSON.' }); }
    }
    await (path === '/api/manage-store' ? manageStore : handler)(req, reply);
  } catch {
    if (!res.headersSent) reply.status(500).json({ message: 'Local deletion service failed.' });
    else res.end();
  }
}
