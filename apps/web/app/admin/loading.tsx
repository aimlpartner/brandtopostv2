import { AdminDashboardSkeleton } from "./_components/admin-skeletons";

export default function AdminLoading() {
  return (
    <AdminDashboardSkeleton
      eyebrow="Control Plane"
      title="Loading View"
      label="Loading admin view"
    />
  );
}
