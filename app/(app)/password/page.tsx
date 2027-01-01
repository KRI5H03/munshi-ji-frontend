import { ChangePassword } from "@/components/auth/change-password";
import { PageHeader } from "@/components/ui/kit";

export const metadata = { title: "Change password — Munshi Ji" };

export default function ChangePasswordPage() {
  return (
    <>
      <PageHeader title="Change password" sub="Your other devices are logged out. This one stays logged in." />
      <ChangePassword />
    </>
  );
}
