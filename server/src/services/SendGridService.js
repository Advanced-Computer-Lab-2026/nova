import sgMail from '@sendgrid/mail';

let isConfigured = false;

function configureSendGrid() {
  const apiKey = process.env.SENDGRID_API_KEY;
  const senderEmail = process.env.SENDER_EMAIL;

  if (!apiKey || !senderEmail) {
    throw new Error('SendGrid requires SENDGRID_API_KEY and SENDER_EMAIL environment variables.');
  }

  if (!isConfigured) {
    sgMail.setApiKey(apiKey);
    isConfigured = true;
  }

  return senderEmail;
}

function escapeHtml(value) {
  return value.replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[character]));
}

async function sendAdvisorMembershipEmail({ fullName, email, action }) {
  const senderEmail = configureSendGrid();
  const isAdded = action === 'added';
  const safeName = escapeHtml(fullName);
  const subject = isAdded
    ? 'You have been added to Nova Advising'
    : 'You have been removed from Nova Advising';
  const plainText = isAdded
    ? `Hello ${fullName},\n\nYou have been added to the Nova advising system. You can now access the advising features assigned to Advisors.\n\nRegards,\nNova Scheduling Team`
    : `Hello ${fullName},\n\nYou have been removed from the Nova advising system. Your account and previous activity history remain available.\n\nRegards,\nNova Scheduling Team`;
  const message = isAdded
    ? `You have been added to the Nova advising system. You can now access the advising features assigned to Advisors.`
    : `You have been removed from the Nova advising system. Your account and previous activity history remain available.`;

  await sgMail.send({
    to: email,
    from: senderEmail,
    subject,
    text: plainText,
    html: `
      <main style="max-width: 560px; margin: 0 auto; padding: 32px; font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6;">
        <h1 style="margin: 0 0 20px; color: #0f766e; font-size: 24px;">Nova Scheduling</h1>
        <p>Hello ${safeName},</p>
        <p>${message}</p>
        <p>If you have questions, please contact the scheduling team.</p>
        <p style="margin-top: 28px;">Regards,<br>Nova Scheduling Team</p>
      </main>
    `
  });
}

export function sendAdvisorAddedEmail(advisor) {
  return sendAdvisorMembershipEmail({ ...advisor, action: 'added' });
}

export function sendAdvisorRemovedEmail(advisor) {
  return sendAdvisorMembershipEmail({ ...advisor, action: 'removed' });
}
