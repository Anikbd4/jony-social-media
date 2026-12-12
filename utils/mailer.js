const nodemailer = require('nodemailer');

const hasEmail = !!(process.env.EMAIL_USER && process.env.EMAIL_PASS);
let transporter = null;

if (hasEmail) {
  try {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });
    console.log('📧 Email service ready: ' + process.env.EMAIL_USER);
  } catch (e) { console.error('Email error:', e.message); }
} else {
  console.log('⚠️  Email not configured — OTP will show in Termux terminal');
}

async function sendOTPEmail(to, code, purpose) {
  const subject = purpose === 'signup' ? 'Anik — Verify your email' : 'Anik — Login verification';
  const heading = purpose === 'signup' ? 'Verify your email' : 'Login verification';
  const subtext = purpose === 'signup' ? 'Use the code below to complete your sign up.' : 'Use the code below to finish signing in.';

  const html = '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f5f5f7;font-family:-apple-system,sans-serif;">' +
    '<div style="max-width:520px;margin:0 auto;padding:40px 20px;">' +
      '<div style="background:#fff;border-radius:18px;padding:40px 32px;box-shadow:0 10px 40px rgba(0,0,0,.08);">' +
        '<div style="text-align:center;margin-bottom:24px;">' +
          '<div style="display:inline-block;width:60px;height:60px;border-radius:18px;background:linear-gradient(135deg,#0071e3,#af52de);color:#fff;font-weight:800;font-size:30px;line-height:60px;text-align:center;letter-spacing:-2px;">A</div>' +
        '</div>' +
        '<h1 style="font-size:24px;font-weight:700;text-align:center;color:#1d1d1f;margin:0 0 8px;">' + heading + '</h1>' +
        '<p style="text-align:center;color:#6e6e73;font-size:14.5px;margin:0 0 28px;">' + subtext + '</p>' +
        '<div style="background:#f5f5f7;border-radius:14px;padding:24px;text-align:center;margin-bottom:28px;">' +
          '<div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#1d1d1f;font-family:monospace;padding-left:10px;">' + code + '</div>' +
        '</div>' +
        '<p style="text-align:center;color:#8e8e93;font-size:12.5px;margin:0;">This code expires in <b>10 minutes</b>.</p>' +
      '</div>' +
      '<p style="text-align:center;color:#8e8e93;font-size:11.5px;margin-top:24px;">' +
        '<b>Anik Social</b> — Made by Mahedi Hassan Anik' +
      '</p>' +
    '</div>' +
  '</body></html>';

  if (!transporter) {
    console.log('\n╔══════════════════════════════════════════╗');
    console.log('║  📧 OTP CODE (DEV MODE)                  ║');
    console.log('╠══════════════════════════════════════════╣');
    console.log('║  To:      ' + to.padEnd(31) + ' ║');
    console.log('║  Purpose: ' + purpose.padEnd(31) + ' ║');
    console.log('║  CODE:    ' + code.padEnd(31) + ' ║');
    console.log('╚══════════════════════════════════════════╝\n');
    return { ok: true, dev: true };
  }

  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
      to, subject, html
    });
    console.log('✅ OTP email sent to ' + to);
    return { ok: true };
  } catch (e) {
    console.error('❌ Email failed: ' + e.message);
    console.log('\n╔══════════════════════════════════════════╗');
    console.log('║  📧 OTP FALLBACK (Email failed)          ║');
    console.log('║  CODE: ' + code.padEnd(34) + ' ║');
    console.log('╚══════════════════════════════════════════╝\n');
    return { ok: false, dev: true, error: e.message };
  }
}

module.exports = { sendOTPEmail, hasEmail };
