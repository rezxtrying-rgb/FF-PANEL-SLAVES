import { notFound } from 'next/navigation';
import { paths, categoryPaths } from '@/lib/model';
import { snapshot } from '@/lib/snapshot';
import Storefront from '@/components/storefront';

export const dynamic = 'force-dynamic';
export default async function StoreSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (![...Object.values(paths), ...Object.values(categoryPaths), 'login', 'signup'].includes(section))
    notFound();
  return <Storefront initial={await snapshot()} initialPath={section} />;
}
