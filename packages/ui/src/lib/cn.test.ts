import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('keeps a text colour standing next to the text-body size', () => {
    expect(
      cn(
        'bg-ink text-ink-foreground hover:bg-accent hover:text-accent-foreground',
        'h-11 px-5 text-body',
      ),
    ).toContain('text-ink-foreground');
  });

  it('still resolves a real font-size conflict', () => {
    expect(cn('text-body', 'text-sm')).toBe('text-sm');
  });

  it('still lets a caller override a text colour', () => {
    expect(cn('text-ink-foreground', 'text-danger')).toBe('text-danger');
  });

  it('resolves the custom shadows against each other', () => {
    expect(cn('shadow-resting', 'shadow-floating')).toBe('shadow-floating');
    expect(cn('shadow-resting', 'shadow-raised')).toBe('shadow-raised');
    expect(cn('shadow-well', 'shadow-well-danger')).toBe('shadow-well-danger');
  });

  it('keeps a background standing next to a well', () => {
    expect(cn('bg-surface-muted shadow-well', 'text-body')).toBe(
      'bg-surface-muted shadow-well text-body',
    );
  });

  it('lets a caller replace a corner, whole or by its side', () => {
    expect(cn('rounded-control', 'rounded-full')).toBe('rounded-full');
    expect(cn('rounded-full', 'rounded-control')).toBe('rounded-control');
    expect(cn('rounded-surface', 'rounded-card')).toBe('rounded-card');
    expect(cn('rounded-t-surface', 'rounded-t-none')).toBe('rounded-t-none');
  });
});
