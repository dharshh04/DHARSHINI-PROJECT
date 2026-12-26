import PDFDocument from 'pdfkit';
import { DateTime } from 'luxon';
import { formatMinutes } from './scheduler/engine.js';

const TYPE_LABEL = { LEARNING: 'Learning', REVISION: 'Revision', PRACTICE: 'Practice', BREAK: 'Break' };
const TYPE_COLOR = { LEARNING: '#6366F1', REVISION: '#8B5CF6', PRACTICE: '#06B6D4', BREAK: '#94A3B8' };

/** Standard PDF fonts only cover WinAnsi; replace other characters so text never renders blank. */
const safe = (s) =>
  String(s ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E -ÿ–—•·]/g, '?');

/** Stream a printable timetable for a plan into `res`. */
export function streamTimetablePdf(res, { plan, studentName, timeZone }) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: safe(plan.title), Author: 'StudyMate AI' } });
  doc.pipe(res);

  const zone = timeZone || 'UTC';
  const pageWidth = doc.page.width - 80;

  // Header
  doc.rect(0, 0, doc.page.width, 86).fill('#6366F1');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('StudyMate AI', 40, 24);
  doc.font('Helvetica').fontSize(11).text(safe(`${plan.title}  ·  ${studentName}`), 40, 52);
  doc.moveDown(2);

  const studySessions = plan.sessions.filter((s) => s.type !== 'BREAK');
  const totalMinutes = studySessions.reduce((m, s) => m + s.durationMinutes, 0);
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12).text('Overview', 40, 104);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#334155')
    .text(
      safe(
        `${DateTime.fromJSDate(plan.startDate, { zone }).toFormat('d LLL yyyy')} – ${DateTime.fromJSDate(plan.endDate, { zone }).toFormat('d LLL yyyy')}` +
          `   ·   ${studySessions.length} study sessions   ·   ${formatMinutes(totalMinutes)} planned   ·   Status: ${plan.status}`
      )
    );
  doc.moveDown(1);

  // Group by day
  const days = new Map();
  for (const s of plan.sessions) {
    const key = DateTime.fromJSDate(s.startTime, { zone }).toISODate();
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(s);
  }

  const cols = [
    { label: 'Time', width: 92 },
    { label: 'Subject', width: 110 },
    { label: 'Session', width: pageWidth - 92 - 110 - 70 - 50 },
    { label: 'Type', width: 70 },
    { label: 'Mins', width: 50 },
  ];

  const ensureSpace = (needed) => {
    if (doc.y + needed > doc.page.height - 50) doc.addPage();
  };

  for (const [day, sessions] of days) {
    ensureSpace(60);
    doc.moveDown(0.6);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(DateTime.fromISO(day, { zone }).toFormat('cccc, d LLLL yyyy'), 40);
    doc.moveDown(0.3);

    // header row
    let x = 40;
    const headerY = doc.y;
    doc.rect(40, headerY - 2, pageWidth, 16).fill('#F1F5F9');
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8);
    for (const c of cols) {
      doc.text(c.label.toUpperCase(), x + 4, headerY + 2, { width: c.width - 8 });
      x += c.width;
    }
    doc.y = headerY + 18;

    for (const s of sessions) {
      const start = DateTime.fromJSDate(s.startTime, { zone });
      const end = DateTime.fromJSDate(s.endTime, { zone });
      const cells = [
        `${start.toFormat('HH:mm')} – ${end.toFormat('HH:mm')}`,
        s.subject?.name ?? '—',
        s.title,
        TYPE_LABEL[s.type] ?? s.type,
        String(s.durationMinutes),
      ];
      const rowHeight = Math.max(16, doc.font('Helvetica').fontSize(9).heightOfString(safe(cells[2]), { width: cols[2].width - 8 }) + 6);
      ensureSpace(rowHeight + 4);
      const y = doc.y;
      x = 40;
      cells.forEach((cell, i) => {
        if (i === 3) doc.fillColor(TYPE_COLOR[s.type] ?? '#334155').font('Helvetica-Bold');
        else doc.fillColor(s.type === 'BREAK' ? '#94A3B8' : '#0F172A').font('Helvetica');
        doc.fontSize(9).text(safe(cell), x + 4, y + 3, { width: cols[i].width - 8 });
        x += cols[i].width;
      });
      doc.moveTo(40, y + rowHeight).lineTo(40 + pageWidth, y + rowHeight).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      doc.y = y + rowHeight + 1;
    }
  }

  if (plan.aiInsights?.strategy) {
    ensureSpace(80);
    doc.moveDown(1);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text('AI study strategy', 40);
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(safe(plan.aiInsights.strategy), 40, doc.y + 4, { width: pageWidth });
  }

  doc.end();
}
