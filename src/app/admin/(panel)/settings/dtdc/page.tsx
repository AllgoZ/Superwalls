import { DtdcSettingsForm } from "@/components/admin/dtdc-settings-form";
import { PageHeader } from "@/components/admin/page-header";
import { getDtdcSettingsForAdmin } from "@/lib/server/admin/queries/dtdc";
import { requireAdmin } from "@/lib/server/admin/session";

// Staff-only and per-user: the navigation blocks on the server by design.
export const instant = false;

export const metadata = { title: "DTDC settings" };

export default async function DtdcSettingsPage() {
  const admin = await requireAdmin("settings.manage");
  const { settings, configured, callsAllowed } = await getDtdcSettingsForAdmin(admin);
  return (
    <>
      <PageHeader title="DTDC courier" description="Booking consignments and following parcels." />
      <div className="max-w-4xl space-y-5">
        {!configured || !callsAllowed ? (
          <p role="note" className="rounded-lg bg-brand-yellow-soft px-3 py-2 text-sm text-[#7a5b00]">
            {!configured ? "The DTDC keys aren't set on this server, so nothing is booked." : "This isn't the live site, so DTDC is not called from here."}
          </p>
        ) : null}
        <DtdcSettingsForm initial={settings} />
      </div>
    </>
  );
}
