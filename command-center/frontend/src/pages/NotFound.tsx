import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/ui';

export default function NotFound() {
  return (
    <EmptyState
      icon={<Compass size={28} />}
      title="Page not found"
      description="That route is not part of the Command Center."
      action={
        <Link
          to="/"
          className="rounded-md bg-brand-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-brand-700"
        >
          Back to Dashboard
        </Link>
      }
    />
  );
}
