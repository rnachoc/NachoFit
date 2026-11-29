import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme/theme-provider';
import SettingsPage from '../page';

describe('SettingsPage', () => {
  it('renders ThemeSwitcher, BackupPanel, and privacy sections', () => {
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>
    );

    expect(screen.getByText('Ajustes')).toBeInTheDocument();
    expect(screen.getByText('Tema y apariencia')).toBeInTheDocument();
    expect(screen.getByText('Objetivos y calculadora TDEE')).toBeInTheDocument();
    expect(screen.getByText('Copia de seguridad y restauración')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar copia/i })).toBeInTheDocument();
    expect(screen.getByText(/sin juicios/i)).toBeInTheDocument();
    expect(screen.getByText(/datos y privacidad/i)).toBeInTheDocument();
  });
});
