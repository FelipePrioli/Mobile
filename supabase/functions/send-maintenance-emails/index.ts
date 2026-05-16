import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type AlertType = "1_month" | "1_week" | "1_day_morning" | "1_day_evening";

type PendingNotification = {
  id: string;
  user_id: string;
  alert_type: AlertType;
  scheduled_date: string;
  maintenance_records: {
    type: string;
    next_due_date: string | null;
    vehicles: { make: string; model: string } | null;
  } | null;
};

function buildMessage(
  alertType: AlertType,
  maintenanceType: string,
  vehicleName: string,
  dueDate: string | null,
): { subject: string; html: string } {
  const formattedDate = dueDate
    ? new Date(dueDate).toLocaleDateString("pt-BR")
    : "em breve";

  let subject = "";
  let headline = "";
  switch (alertType) {
    case "1_month":
      subject = `Manutenção em 1 mês: ${maintenanceType}`;
      headline = `A ${maintenanceType} do ${vehicleName} está programada para ${formattedDate}.`;
      break;
    case "1_week":
      subject = `Manutenção em 1 semana: ${maintenanceType}`;
      headline = `A ${maintenanceType} do ${vehicleName} acontece em ${formattedDate}.`;
      break;
    case "1_day_morning":
      subject = `Lembrete: manutenção amanhã (${maintenanceType})`;
      headline = `Não esqueça: a ${maintenanceType} do ${vehicleName} é amanhã (${formattedDate}).`;
      break;
    case "1_day_evening":
      subject = `Manutenção amanhã: ${maintenanceType}`;
      headline = `Lembrete noturno: ${maintenanceType} do ${vehicleName} está agendada para amanhã (${formattedDate}).`;
      break;
  }

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f5f5f7; margin:0; padding:24px; color:#1c1c1e;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:12px; overflow:hidden;">
      <tr>
        <td style="padding:24px 28px; background:#007AFF; color:#ffffff;">
          <h1 style="margin:0; font-size:20px;">Lembrete de Manutenção</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <p style="font-size:16px; line-height:1.5; margin:0 0 16px;">${headline}</p>
          <p style="font-size:14px; color:#6e6e73; line-height:1.5; margin:0;">
            Abra o aplicativo para revisar os detalhes desta manutenção e confirmar o agendamento.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 28px 28px; font-size:12px; color:#8e8e93;">
          Você recebeu este email porque registrou uma manutenção com data prevista.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const fromAddress = Deno.env.get("RESEND_FROM_EMAIL") ?? "onboarding@resend.dev";
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!resendApiKey) {
      return new Response(
        JSON.stringify({ error: "RESEND_API_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const now = new Date().toISOString();

    const { data: pending, error: fetchError } = await supabase
      .from("maintenance_notifications")
      .select(`
        id,
        user_id,
        alert_type,
        scheduled_date,
        maintenance_records (
          type,
          next_due_date,
          vehicles ( make, model )
        )
      `)
      .is("email_sent_at", null)
      .lte("scheduled_date", now)
      .limit(50)
      .returns<PendingNotification[]>();

    if (fetchError) throw fetchError;
    if (!pending || pending.length === 0) {
      return new Response(
        JSON.stringify({ processed: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const userIds = [...new Set(pending.map((n) => n.user_id))];
    const { data: usersData, error: usersError } = await supabase.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (usersError) throw usersError;

    const emailByUser = new Map<string, string>();
    for (const u of usersData.users) {
      if (userIds.includes(u.id) && u.email) {
        emailByUser.set(u.id, u.email);
      }
    }

    let processed = 0;
    const errors: string[] = [];

    for (const notif of pending) {
      const email = emailByUser.get(notif.user_id);
      const record = notif.maintenance_records;
      if (!email || !record) {
        await supabase
          .from("maintenance_notifications")
          .update({ email_sent_at: now })
          .eq("id", notif.id);
        continue;
      }

      const vehicleName = record.vehicles
        ? `${record.vehicles.make} ${record.vehicles.model}`
        : "seu veículo";
      const { subject, html } = buildMessage(
        notif.alert_type,
        record.type,
        vehicleName,
        record.next_due_date,
      );

      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [email],
          subject,
          html,
        }),
      });

      if (!resp.ok) {
        const text = await resp.text();
        errors.push(`notif ${notif.id}: ${resp.status} ${text}`);
        continue;
      }

      await supabase
        .from("maintenance_notifications")
        .update({ email_sent_at: new Date().toISOString() })
        .eq("id", notif.id);
      processed++;
    }

    return new Response(
      JSON.stringify({ processed, errors }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("send-maintenance-emails error:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
