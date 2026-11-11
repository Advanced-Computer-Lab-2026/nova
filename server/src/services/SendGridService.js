import sgMail from "@sendgrid/mail";

let isConfigured = false;

function configureSendGrid() {
  const apiKey = process.env.SENDGRID_API_KEY;
  const senderEmail = process.env.SENDER_EMAIL;

  if (!apiKey || !senderEmail) {
    throw new Error(
      "SendGrid requires SENDGRID_API_KEY and SENDER_EMAIL environment variables.",
    );
  }

  if (!isConfigured) {
    sgMail.setApiKey(apiKey);
    isConfigured = true;
  }

  return senderEmail;
}

function escapeHtml(value) {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;",
      })[character],
  );
}

async function sendAdvisorMembershipEmail({ fullName, email, action }) {
  const senderEmail = configureSendGrid();
  const isAdded = action === "added";
  const safeName = escapeHtml(fullName);
  const subject = isAdded
    ? "You have been added to Nova Advising"
    : "You have been removed from Nova Advising";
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
    `,
  });
}

export function sendAdvisorAddedEmail(advisor) {
  return sendAdvisorMembershipEmail({ ...advisor, action: "added" });
}

export function sendAdvisorRemovedEmail(advisor) {
  return sendAdvisorMembershipEmail({ ...advisor, action: "removed" });
}

export async function sendPasswordResetEmail({ fullName, email, otp }) {
  const senderEmail = configureSendGrid();
  const safeName = escapeHtml(fullName);
  const safeOtp = escapeHtml(String(otp));

  await sgMail.send({
    to: email,
    from: senderEmail,
    subject: "Reset your Nova password",
    text: `Hello ${fullName},

Your password reset code is: ${otp}

This code expires in 10 minutes. Do not share it with anyone.
If you did not request a password reset, you can ignore this email.

Regards,
Nova Scheduling Team`,
    html: `
      <main style="max-width: 560px; margin: 0 auto; padding: 32px; font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6;">
        <h1 style="color: #0f766e;">Reset your password</h1>
        <p>Hello ${safeName},</p>
        <p>Your password reset code is:</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px;">
          ${safeOtp}
        </p>
        <p>This code expires in 10 minutes. Do not share it with anyone.</p>
        <p>If you did not request a password reset, you can ignore this email.</p>
        <p>Regards,<br>Nova Scheduling Team</p>
      </main>
    `,
  });
}


export async function sendProbationWarningEmail({ fullName, email }) {
  const senderEmail = configureSendGrid();
  const safeName = escapeHtml(fullName);
  const warning = 'You have remained on academic probation for two consecutive semesters. If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor to discuss your academic plan.';
  await sgMail.send({
    to: email,
    from: senderEmail,
    subject: 'Academic probation warning',
    text: `Hello ${fullName},\n\n${warning}\n\nRegards,\nNova Scheduling Team`,
    html: `<main style="max-width:560px;margin:0 auto;padding:32px;font-family:Arial,sans-serif;color:#1f2937;line-height:1.6"><h1 style="color:#0f766e">Academic probation warning</h1><p>Hello ${safeName},</p><p>${warning}</p><p>Regards,<br>Nova Scheduling Team</p></main>`
  });
}
