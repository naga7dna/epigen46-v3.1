import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { maybeUser, getOrCreateUserProject } from "@/lib/auth";

export const maxDuration = 30;

/**
 * POST /api/contact — the landing-page contact form.
 * Forwards the message by email to CONTACT_TO (default naga7dna@gmail.com)
 * with a clear subject line, and stores it in the DB as a fallback.
 *
 * SMTP access is read from env (add to .env):
 *   SMTP_HOST (default smtp.gmail.com), SMTP_PORT (465), SMTP_USER,
 *   SMTP_PASS (Gmail app password), CONTACT_TO (naga7dna@gmail.com),
 *   CONTACT_FROM (optional, defaults to SMTP_USER).
 * Without credentials the email step is skipped (message is still stored in
 * the DB) so the form never breaks — the response says whether the email
 * went out.
 */
async function sendContactEmail(p: {
  name: string;
  email: string;
  message: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const host = process.env.SMTP_HOST ?? "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT ?? 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return { sent: false, reason: "no-smtp-credentials" };

  const to = process.env.CONTACT_TO ?? "naga7dna@gmail.com";
  const from = process.env.CONTACT_FROM ?? user;
  const subject = `epigen46 contact — ${p.name}`;

  /* raw SMTP over TLS using node's built-in modules (no nodemailer dep).
     Line-buffered state machine: TCP may split a multi-line reply (e.g.
     EHLO's "250-…\r\n250 SMTPUTF8") across chunks, so responses are only
     acted on when a FINAL line ("NNN ", space after the code) arrives. */
  const { connect } = await import("tls");
  return new Promise((resolve) => {
    let settled = false;
    let buffer = "";
    let stage = 0;
    function done(r: { sent: boolean; reason?: string }) {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(r);
    }
    const socket = connect({ host, port, rejectUnauthorized: false });
    socket.setTimeout(15000, () => done({ sent: false, reason: "timeout" }));
    socket.on("error", (e) => done({ sent: false, reason: e.message }));

    const cmds: string[] = [
      `EHLO epigen46\r\n`,
      `AUTH LOGIN\r\n`,
      `${Buffer.from(user).toString("base64")}\r\n`,
      `${Buffer.from(pass).toString("base64")}\r\n`,
      `MAIL FROM:<${from}>\r\n`,
      `RCPT TO:<${to}>\r\n`,
      `DATA\r\n`,
    ];
    const body = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      `Reply-To: ${p.email}`,
      `Content-Type: text/plain; charset=utf-8`,
      ``,
      `Name: ${p.name}`,
      `Email: ${p.email}`,
      ``,
      p.message,
      `.\r\n`,
    ].join("\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      /* keep any trailing partial line in the buffer */
      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        const code = parseInt(line.slice(0, 3), 10);
        if (Number.isNaN(code)) continue;
        /* continuation line ("250-…") — reply not finished yet */
        if (/^\d{3}-/.test(line)) continue;

        stage++;
        if (stage === 1 && code !== 220) return done({ sent: false, reason: "greeting" });
        if (stage === 2 && code !== 250) return done({ sent: false, reason: "ehlo" });
        if (stage === 3 && code !== 334) return done({ sent: false, reason: "auth-start" });
        if (stage === 4 && code !== 334) return done({ sent: false, reason: "auth-user" });
        if (stage === 5 && code !== 235) return done({ sent: false, reason: "auth-pass" });
        if (stage === 6 && code !== 250) return done({ sent: false, reason: "mail-from" });
        if (stage === 7 && code !== 250 && code !== 251) return done({ sent: false, reason: "rcpt" });
        if (stage === 8 && code !== 354) return done({ sent: false, reason: "data" });

        if (stage === 8) {
          socket.write(body);
          return;
        }
        if (stage === 9) {
          if (code !== 250) return done({ sent: false, reason: "send" });
          socket.write(`QUIT\r\n`);
          return done({ sent: true });
        }
        /* previous stages: send the next command */
        socket.write(cmds[stage - 1] ?? `QUIT\r\n`);
      }
    });
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { name?: string; email?: string; message?: string };
    const name = (body.name ?? "").toString().trim().slice(0, 120);
    const email = (body.email ?? "").toString().trim().slice(0, 200);
    const message = (body.message ?? "").toString().trim().slice(0, 5000);

    if (!name || !email || !message) {
      return NextResponse.json({ error: "name, email and message are required" }, { status: 400 });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json({ error: "invalid email" }, { status: 400 });
    }

    /* email to the team inbox (best-effort, with subject) */
    const mail = await sendContactEmail({ name, email, message });

    /* best-effort persistence under the sender's (or the guest) project */
    try {
      const user = await maybeUser(req);
      const project = await getOrCreateUserProject(user);
      await db.searchQuery.create({
        data: {
          projectId: project.id,
          query: `CONTACT — ${name} <${email}>: ${message.slice(0, 400)}`,
          tool: "contact",
        },
      });
    } catch {
      /* best-effort persistence — the reply is still optimistic */
    }

    return NextResponse.json({ ok: true, emailed: mail.sent, emailReason: mail.reason });
  } catch {
    return NextResponse.json({ error: "Could not send message" }, { status: 500 });
  }
}
