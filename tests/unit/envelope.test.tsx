import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Envelope, WaxSeal } from '@/components/envelope';
import { renderWithIntl } from '../support/render';

describe('<Envelope />', () => {
  it('renders a sealed envelope with an Uzbek accessible name by default', () => {
    const { container } = renderWithIntl(<Envelope />);
    expect(screen.getByRole('img', { name: 'Muhrlangan konvert' })).toBeInTheDocument();
    expect(container.querySelector('[data-component="envelope"]')).toHaveAttribute(
      'data-state',
      'closed',
    );
  });

  it('names the addressee in the label and writes it in script', () => {
    const { container } = renderWithIntl(<Envelope addressee="Leylaga" />);
    expect(screen.getByRole('img', { name: 'Muhrlangan konvert, Leylaga' })).toBeInTheDocument();
    const script = container.querySelector('.font-script');
    expect(script).toHaveTextContent('Leylaga');
    // Light paper → burgundy ink (design rule)
    expect(script).toHaveStyle({ color: '#642B3B' });
  });

  it('uses soft gold script ink on dark paper', () => {
    const { container } = renderWithIntl(<Envelope paper="#2F2A27" addressee="Nodira" />);
    expect(container.querySelector('.font-script')).toHaveStyle({ color: '#D9C29A' });
  });

  it('is translated into English', () => {
    renderWithIntl(<Envelope addressee="For Leyla" />, { locale: 'en' });
    expect(screen.getByRole('img', { name: 'Sealed envelope, For Leyla' })).toBeInTheDocument();
  });

  it('shows the wax seal with the default "M" monogram', () => {
    const { container } = renderWithIntl(<Envelope />);
    const seal = container.querySelector('[data-part="seal"] [data-component="wax-seal"]');
    expect(seal).not.toBeNull();
    expect(seal?.querySelectorAll('text')[1]).toHaveTextContent('M');
  });

  it('can hide the seal', () => {
    const { container } = renderWithIntl(<Envelope showSeal={false} />);
    expect(container.querySelector('[data-part="seal"]')).toBeNull();
  });

  it('renders the open state with flap, rising letter and pocket parts', () => {
    const { container } = renderWithIntl(<Envelope open />);
    expect(
      screen.getByRole('img', { name: 'Ichida xat bor ochilgan konvert' }),
    ).toBeInTheDocument();
    for (const part of ['flap', 'letter', 'pocket']) {
      expect(container.querySelector(`[data-part="${part}"]`), part).not.toBeNull();
    }
    expect(container.querySelector('[data-component="envelope"]')).toHaveAttribute(
      'data-state',
      'open',
    );
  });

  it('can be marked decorative', () => {
    const { container } = renderWithIntl(<Envelope label={null} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('applies the theme colours to the drawing', () => {
    const { container } = renderWithIntl(<Envelope open paper="#E8D6D0" liner="#B49A70" />);
    expect(container.querySelector('[data-part="flap"]')).toHaveAttribute('fill', '#B49A70');
    expect(container.querySelector('[data-part="pocket"]')).toHaveAttribute('fill', '#E8D6D0');
  });
});

describe('<WaxSeal />', () => {
  it('is decorative unless given a label', () => {
    const { container } = renderWithIntl(<WaxSeal />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('exposes a label when provided', () => {
    renderWithIntl(<WaxSeal label="Amir bosgan muhr" />);
    expect(screen.getByRole('img', { name: 'Amir bosgan muhr' })).toBeInTheDocument();
  });

  it('gives every instance its own gradient id', () => {
    const { container } = renderWithIntl(
      <>
        <WaxSeal color="#642B3B" />
        <WaxSeal color="#642B3B" />
      </>,
    );
    const ids = [...container.querySelectorAll('radialGradient')].map((g) => g.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    // Each body path references its own gradient.
    const fills = [...container.querySelectorAll('path[fill^="url("]')].map((p) =>
      p.getAttribute('fill'),
    );
    expect(fills).toEqual(ids.map((id) => `url(#${id})`));
  });

  it('truncates the monogram to two characters', () => {
    const { container } = renderWithIntl(<WaxSeal monogram="Amir" />);
    expect(container.querySelectorAll('text')[1]).toHaveTextContent(/^Am$/);
  });
});
