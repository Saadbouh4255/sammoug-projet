import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

export function NotFoundPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="صفحة غير موجودة" />
      <EmptyState
        title="لم نجد هذه الصفحة"
        description="ربما تغيّر الرابط أو لم تعد الصفحة متاحة. يمكنك العودة إلى الرئيسية."
        icon={<Compass size={24} />}
        action={
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-forest px-4 text-sm font-bold text-white transition hover:bg-forest-deep"
          >
            العودة إلى الرئيسية
          </Link>
        }
      />
    </div>
  );
}
