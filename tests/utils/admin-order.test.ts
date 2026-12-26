import { describe, expect, it } from 'vitest';
import {
  buildShipmentUpdatePayload,
  getVisitSourceLabel,
  isInvalidTrackingUrl,
  normalizeTrackingUrl,
} from '@/utils/admin-order';

describe('getVisitSourceLabel', () => {
  it.each([
    ['google.com', 'Google'], ['google.co.uk', 'Google'], ['com.google.android.googlequicksearchbox', 'Google'],
    ['l.instagram.com', 'Instagram'], ['ig', 'Instagram'], ['TikTok', 'TikTok'], ['m.facebook.com', 'Facebook'],
    ['t.co', 'X'], ['chatgpt.com', 'ChatGPT'], ['direct', 'Direct'],
    ['notgoogle.com', 'notgoogle.com'], ['Rakku-Con flyer', 'Rakku-Con flyer'],
  ])('shows %s as %s', (source, label) => {
    expect(getVisitSourceLabel({ source })).toBe(label);
  });
});

describe('buildShipmentUpdatePayload', () => {
  it('returns an empty payload when there are no shipment changes', () => {
    expect(buildShipmentUpdatePayload({
      carrierName: 'Canada Post',
      trackingNumber: 'TRACK-123',
      trackingUrl: 'https://track.example.com/TRACK-123',
    }, {
      carrierName: 'Canada Post',
      trackingNumber: 'TRACK-123',
      trackingUrl: 'https://track.example.com/TRACK-123',
      shippedAt: null,
      deliveredAt: null,
    })).toEqual({});
  });

  it('normalizes valid http and https tracking urls', () => {
    expect(normalizeTrackingUrl(' https://track.example.com/TRACK-123 ')).toBe(
      'https://track.example.com/TRACK-123',
    );
    expect(normalizeTrackingUrl('http://track.example.com/TRACK-123')).toBe(
      'http://track.example.com/TRACK-123',
    );
  });

  it('drops invalid tracking urls from the shipment payload', () => {
    expect(normalizeTrackingUrl('javascript:alert(1)')).toBeNull();

    expect(buildShipmentUpdatePayload({
      carrierName: '',
      trackingNumber: '',
      trackingUrl: 'ftp://track.example.com/TRACK-123',
    }, null)).toEqual({});
  });

  it('spots a tracking link that would be dropped, but accepts a blank one', () => {
    expect(isInvalidTrackingUrl('canadapost.ca/track')).toBe(true);
    expect(isInvalidTrackingUrl('ftp://track.example.com/1')).toBe(true);
    expect(isInvalidTrackingUrl('https://track.example.com/1')).toBe(false);
    expect(isInvalidTrackingUrl('  ')).toBe(false);
  });
});
