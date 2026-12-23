import { StoreBannerRow } from '@/components/layout/store-banner';
import type { IStoreBannerSettings } from '@/interfaces/settings';

/**
 * Holds the fixed header's place in the page. Until the header is measured, an invisible copy of
 * the announcement reserves the same height, so nothing below moves when the header arrives.
 */
export function HeaderSpacer(props: { banner?: IStoreBannerSettings | null; measuredHeight?: number | null }) {
  if (props.measuredHeight) {
    return <div style={{ height: props.measuredHeight }} aria-hidden="true" />;
  }

  return (
    <div aria-hidden="true" className="invisible">
      {props.banner ? <StoreBannerRow banner={props.banner} autoRotate={false} /> : null}
      <div className="h-[64px] border-b" />
    </div>
  );
}
