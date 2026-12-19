import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/field';
import { InlineMessage } from '@/components/ui/inline-message';
import { OptionRows } from '@/components/ui/option-rows';
import { StatusBadge } from '@/components/ui/status-badge';
import { SwatchGroup } from '@/components/ui/swatch-group';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils/cn';

describe('<Button />', () => {
  it('is a real button that fires onClick', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Muhrlash va yuborish</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Muhrlash va yuborish' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });

  it('while loading: busy, blocks clicks, stays focusable and announces the verb', async () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="Muhrlanmoqda…" onClick={onClick}>
        Muhrlash va yuborish
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled(); // focus is not lost while loading
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    // Only the loading label is exposed; the idle label is hidden from AT but
    // still occupies space, so the width doesn't change.
    expect(button).toHaveAccessibleName('Muhrlanmoqda…');
    expect(screen.getByText('Muhrlash va yuborish').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('keeps the primary colours while loading (E2) but greys out when disabled', () => {
    render(
      <>
        <Button loading loadingLabel="…">
          A
        </Button>
        <Button disabled>B</Button>
      </>,
    );
    const [loading, disabled] = screen.getAllByRole('button');
    expect(loading?.className).toContain('bg-burgundy');
    expect(disabled).toBeDisabled();
  });

  it('does not submit a form while loading', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading loadingLabel="Saqlanmoqda…">
          Saqlash
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('<TextField />', () => {
  it('associates the label, help and error with the input', () => {
    render(
      <TextField
        label="Uning telefon raqami"
        help="+998 bilan"
        error="Raqamda bitta raqam yetishmayapti."
        defaultValue="+998 90 123 45 6"
      />,
    );
    const input = screen.getByLabelText('Uning telefon raqami');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/Raqamda bitta raqam yetishmayapti\./);
    expect(input).toHaveAccessibleDescription(/\+998 bilan/);
    expect(screen.getByRole('alert')).toHaveTextContent('Raqamda bitta raqam yetishmayapti.');
  });

  it('marks success without claiming invalidity', () => {
    render(<TextField label="Ism" success="Saqlandi" defaultValue="Amir" />);
    const input = screen.getByLabelText('Ism');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAttribute('data-state', 'success');
    expect(screen.getByRole('status')).toHaveTextContent('Saqlandi');
  });
});

describe('<Switch />', () => {
  function Harness() {
    const [on, setOn] = useState(false);
    return <Switch checked={on} onCheckedChange={setOn} label="Ochilganda xabar bering" />;
  }

  it('is a switch named by its label and toggles aria-checked', async () => {
    render(<Harness />);
    const control = screen.getByRole('switch', { name: 'Ochilganda xabar bering' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(control);
    expect(control).toHaveAttribute('aria-checked', 'true');
    control.focus();
    await userEvent.keyboard(' ');
    expect(control).toHaveAttribute('aria-checked', 'false');
  });
});

describe('<OptionRows />', () => {
  it('is a labelled radio group with arrow-key selection', async () => {
    const onValueChange = vi.fn();
    render(
      <OptionRows
        name="occasion"
        legend="Munosabat"
        defaultValue="anniversary"
        onValueChange={onValueChange}
        options={[
          { value: 'anniversary', label: 'Yubiley' },
          { value: 'birthday', label: 'Tug‘ilgan kun' },
        ]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Munosabat' })).toBeInTheDocument();
    const first = screen.getByRole('radio', { name: 'Yubiley' });
    expect(first).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Tug‘ilgan kun' }));
    expect(onValueChange).toHaveBeenCalledWith('birthday');
  });
});

describe('<SwatchGroup />', () => {
  it('names every colour for assistive tech', () => {
    render(
      <SwatchGroup
        name="wax"
        legend="Mum rangi"
        defaultValue="burgundy"
        options={[
          { value: 'burgundy', label: 'To‘q bordo', color: '#642B3B' },
          { value: 'gold', label: 'Antik oltin', color: '#B49A70' },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'To‘q bordo' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Antik oltin' })).not.toBeChecked();
  });
});

describe('<Chip />', () => {
  it('exposes its selected state with aria-pressed', () => {
    render(<Chip pressed>Biroz yig‘ladim</Chip>);
    expect(screen.getByRole('button', { name: 'Biroz yig‘ladim' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('<InlineMessage /> and <StatusBadge />', () => {
  it('announces errors as alerts and other tones as status', () => {
    render(
      <>
        <InlineMessage tone="error">Juda katta</InlineMessage>
        <InlineMessage tone="success">Yuborildi</InlineMessage>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Juda katta');
    expect(screen.getByRole('status')).toHaveTextContent('Yuborildi');
  });

  it('conveys status in text, not only colour', () => {
    render(<StatusBadge tone="opened">Ochilgan · 2 soat oldin</StatusBadge>);
    expect(screen.getByText('Ochilgan · 2 soat oldin')).toBeInTheDocument();
  });
});

describe('cn()', () => {
  it('keeps custom font sizes and colours together (tailwind-merge configured)', () => {
    expect(cn('text-label text-ink')).toBe('text-label text-ink');
    expect(cn('text-small', 'text-letter')).toBe('text-letter');
    expect(cn('bg-ivory', 'bg-burgundy')).toBe('bg-burgundy');
  });
});
