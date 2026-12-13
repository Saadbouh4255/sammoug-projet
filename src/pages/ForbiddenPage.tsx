import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";

export function ForbiddenPage({ message }: { message: string }) {
  return (
    <div className="space-y-4">
      <PageHeader title="صلاحية غير كافية" />
      <EmptyState
        title="هذه الصفحة لمالكة الصندوق فقط"
        description={message}
        icon={<ShieldAlert size={24} />}
        action={
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-sage-soft px-4 text-sm font-bold text-forest transition hover:bg-[#dfe8e1]"
          >
            العودة إلى الرئيسية
          </Link>
        }
      />
    </div>
  );
}
