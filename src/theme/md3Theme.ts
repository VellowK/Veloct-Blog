import { createTheme, type PaletteMode, type Theme } from '@mui/material/styles';

/**
 * Material Design 3 (MD3) tonal color roles derived from Veloct Blog's warm terracotta/coral seed (#CC785C)
 * with warm-neutral surfaces and warm-teal tertiary accent.
 */
export interface Md3ColorRoles {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  warning: string;
  warningContainer: string;
  onWarningContainer: string;
  success: string;
  successContainer: string;
  onSuccessContainer: string;
  surface: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  scrim: string;
}

export const MD3_DARK: Md3ColorRoles = {
  primary: '#E09277',
  onPrimary: '#2D1209',
  primaryContainer: '#693422',
  onPrimaryContainer: '#FFDBCF',
  secondary: '#D8C2B8',
  onSecondary: '#3C2D27',
  secondaryContainer: '#53433C',
  onSecondaryContainer: '#F5DED4',
  tertiary: '#6EC5B3',
  onTertiary: '#00382F',
  tertiaryContainer: '#1D4F46',
  onTertiaryContainer: '#B7F0E3',
  error: '#F2B8B5',
  onError: '#601410',
  errorContainer: '#6B2420',
  onErrorContainer: '#F9DEDC',
  warning: '#F0C25B',
  warningContainer: '#4E3B10',
  onWarningContainer: '#FFE6A8',
  success: '#7AD18E',
  successContainer: '#1D4729',
  onSuccessContainer: '#C5F5CE',
  surface: '#171513',
  surfaceDim: '#12100E',
  surfaceContainerLowest: '#110F0D',
  surfaceContainerLow: '#1F1D1A',
  surfaceContainer: '#262320',
  surfaceContainerHigh: '#302C28',
  surfaceContainerHighest: '#3B3632',
  onSurface: '#F3EDE6',
  onSurfaceVariant: '#BDB3A8',
  outline: '#8F857B',
  outlineVariant: '#443E38',
  inverseSurface: '#EAE1D9',
  inverseOnSurface: '#2E2A26',
  scrim: 'rgba(0, 0, 0, 0.56)',
};

export const MD3_LIGHT: Md3ColorRoles = {
  primary: '#B55E42',
  onPrimary: '#FFFFFF',
  primaryContainer: '#FFDBCF',
  onPrimaryContainer: '#3B1306',
  secondary: '#76574B',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#F7DFD5',
  onSecondaryContainer: '#2B160E',
  tertiary: '#287668',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#BEEFE4',
  onTertiaryContainer: '#042E27',
  error: '#B3261E',
  onError: '#FFFFFF',
  errorContainer: '#F9DEDC',
  onErrorContainer: '#410E0B',
  warning: '#946800',
  warningContainer: '#FCEFC7',
  onWarningContainer: '#3A2800',
  success: '#256F3A',
  successContainer: '#D4F5DC',
  onSuccessContainer: '#0A3617',
  surface: '#FBF8F5',
  surfaceDim: '#E6DFD8',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F5EFEA',
  surfaceContainer: '#EFE9E3',
  surfaceContainerHigh: '#E8E1DA',
  surfaceContainerHighest: '#E1D9D1',
  onSurface: '#201B18',
  onSurfaceVariant: '#5A4F48',
  outline: '#85776E',
  outlineVariant: '#D8CCC3',
  inverseSurface: '#342F2B',
  inverseOnSurface: '#F7EFE8',
  scrim: 'rgba(0, 0, 0, 0.36)',
};

export function md3Roles(mode: PaletteMode): Md3ColorRoles {
  return mode === 'dark' ? MD3_DARK : MD3_LIGHT;
}

declare module '@mui/material/styles' {
  interface Theme {
    md3: Md3ColorRoles;
  }
  interface ThemeOptions {
    md3?: Md3ColorRoles;
  }
}

export function createMd3Theme(mode: PaletteMode): Theme {
  const c = md3Roles(mode);

  return createTheme({
    md3: c,
    palette: {
      mode,
      primary: {
        main: c.primary,
        contrastText: c.onPrimary,
      },
      secondary: {
        main: c.secondary,
        contrastText: c.onSecondary,
      },
      error: {
        main: c.error,
        contrastText: c.onError,
      },
      warning: {
        main: c.warning,
      },
      success: {
        main: c.success,
      },
      info: {
        main: c.tertiary,
      },
      background: {
        default: c.surface,
        paper: c.surfaceContainer,
      },
      text: {
        primary: c.onSurface,
        secondary: c.onSurfaceVariant,
      },
      divider: c.outlineVariant,
    },
    shape: {
      borderRadius: 12,
    },
    typography: {
      fontFamily: [
        'Inter',
        '-apple-system',
        'BlinkMacSystemFont',
        '"Segoe UI"',
        '"Microsoft YaHei"',
        '"PingFang SC"',
        'sans-serif',
      ].join(', '),
      h4: {
        fontSize: '1.625rem',
        fontWeight: 600,
        letterSpacing: '-0.02em',
        lineHeight: 1.25,
      },
      h5: {
        fontSize: '1.25rem',
        fontWeight: 600,
        letterSpacing: '-0.015em',
        lineHeight: 1.3,
      },
      h6: {
        fontSize: '1rem',
        fontWeight: 600,
        lineHeight: 1.4,
      },
      subtitle1: {
        fontSize: '0.9375rem',
        fontWeight: 600,
      },
      subtitle2: {
        fontSize: '0.8125rem',
        fontWeight: 600,
      },
      body1: {
        fontSize: '0.9375rem',
        lineHeight: 1.55,
      },
      body2: {
        fontSize: '0.84375rem',
        lineHeight: 1.5,
      },
      caption: {
        fontSize: '0.75rem',
        lineHeight: 1.4,
      },
      button: {
        textTransform: 'none',
        fontWeight: 500,
        letterSpacing: '0.01em',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          '*, *::before, *::after': {
            boxSizing: 'border-box',
          },
          'html, body, #root': {
            height: '100%',
            margin: 0,
            padding: 0,
            backgroundColor: c.surface,
            color: c.onSurface,
            overflow: 'hidden',
          },
          '::-webkit-scrollbar': {
            width: 8,
            height: 8,
          },
          '::-webkit-scrollbar-track': {
            background: 'transparent',
          },
          '::-webkit-scrollbar-thumb': {
            background: c.outlineVariant,
            borderRadius: 9999,
          },
          '::-webkit-scrollbar-thumb:hover': {
            background: c.outline,
          },
          code: {
            fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Mono", Consolas, monospace',
          },
          '@keyframes app-rise-in': {
            from: { opacity: 0, transform: 'translateY(8px)' },
            to: { opacity: 1, transform: 'none' },
          },
          '.content--rise': {
            animation: 'app-rise-in 260ms ease-out',
          },
          '@media (prefers-reduced-motion: reduce)': {
            '.content--rise': { animation: 'none' },
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 9999,
            paddingInline: 20,
            minHeight: 38,
            whiteSpace: 'nowrap',
            gap: 6,
            '&.MuiButton-contained.MuiButton-colorSecondary': {
              backgroundColor: c.secondaryContainer,
              color: c.onSecondaryContainer,
              '&:hover': {
                backgroundColor: c.surfaceContainerHighest,
              },
            },
            '&.MuiButton-outlined.MuiButton-colorError': {
              borderColor: c.error,
              color: c.error,
            },
          },
          sizeSmall: {
            minHeight: 32,
            paddingInline: 14,
            fontSize: '0.8125rem',
          },
          sizeLarge: {
            minHeight: 44,
            paddingInline: 24,
          },
          outlined: {
            borderColor: c.outlineVariant,
            color: c.onSurface,
            '&:hover': {
              borderColor: c.outline,
              backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            color: c.onSurfaceVariant,
            '&:hover': {
              color: c.onSurface,
            },
          },
        },
      },
      MuiPaper: {
        defaultProps: {
          elevation: 0,
        },
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
          outlined: {
            borderColor: c.outlineVariant,
          },
        },
      },
      MuiCard: {
        defaultProps: {
          elevation: 0,
          variant: 'outlined',
        },
        styleOverrides: {
          root: {
            borderRadius: 16,
            backgroundColor: c.surfaceContainer,
            borderColor: c.outlineVariant,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 28,
            backgroundColor: c.surfaceContainerHigh,
            border: `1px solid ${c.outlineVariant}`,
            padding: 4,
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            fontSize: '1.25rem',
            fontWeight: 600,
            padding: '20px 24px 12px',
          },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: {
            padding: '8px 24px 16px',
          },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: '12px 24px 20px',
            gap: 8,
          },
        },
      },
      MuiTextField: {
        defaultProps: {
          variant: 'outlined',
          size: 'small',
          fullWidth: true,
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            backgroundColor: c.surfaceContainerLowest,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: c.outlineVariant,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: c.outline,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderWidth: 2,
              borderColor: c.primary,
            },
          },
        },
      },
      MuiSelect: {
        defaultProps: {
          size: 'small',
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 12,
            backgroundColor: c.surfaceContainerHigh,
            border: `1px solid ${c.outlineVariant}`,
            marginTop: 4,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            marginInline: 6,
            marginBlock: 2,
            fontSize: '0.875rem',
          },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: {
            width: 52,
            height: 32,
            padding: 0,
            display: 'inline-flex',
            alignItems: 'center',
            '& .MuiSwitch-switchBase': {
              padding: 0,
              margin: 4,
              transitionDuration: '200ms',
              '&.Mui-checked': {
                transform: 'translateX(20px)',
                color: c.onPrimary,
                '& .MuiSwitch-thumb': {
                  width: 24,
                  height: 24,
                  backgroundColor: c.onPrimary,
                },
                '& + .MuiSwitch-track': {
                  backgroundColor: c.primary,
                  borderColor: c.primary,
                  opacity: 1,
                },
              },
            },
            '& .MuiSwitch-thumb': {
              width: 16,
              height: 16,
              margin: 4,
              boxShadow: 'none',
              backgroundColor: c.outline,
              transition: 'width 150ms, height 150ms, margin 150ms',
            },
            '& .MuiSwitch-switchBase.Mui-checked .MuiSwitch-thumb': {
              margin: 0,
            },
            '& .MuiSwitch-track': {
              borderRadius: 9999,
              backgroundColor: c.surfaceContainerHighest,
              border: `2px solid ${c.outline}`,
              opacity: 1,
              boxSizing: 'border-box',
            },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          root: {
            minHeight: 42,
            borderBottom: `1px solid ${c.outlineVariant}`,
          },
          indicator: {
            height: 3,
            borderRadius: '3px 3px 0 0',
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 42,
            textTransform: 'none',
            fontWeight: 500,
            fontSize: '0.875rem',
            paddingInline: 18,
          },
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            overflow: 'hidden',
            border: `1px solid ${c.outlineVariant}`,
            backgroundColor: c.surfaceContainerLow,
          },
          grouped: {
            border: 0,
            borderRadius: '9999px !important',
            margin: 2,
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 500,
            fontSize: '0.8125rem',
            padding: '5px 14px',
            color: c.onSurfaceVariant,
            '&.Mui-selected': {
              backgroundColor: c.secondaryContainer,
              color: c.onSecondaryContainer,
              '&:hover': {
                backgroundColor: c.secondaryContainer,
              },
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            fontWeight: 500,
            fontSize: '0.78125rem',
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            alignItems: 'center',
            fontSize: '0.875rem',
            '&.MuiAlert-standard.MuiAlert-colorError': {
              backgroundColor: c.errorContainer,
              color: c.onErrorContainer,
            },
            '&.MuiAlert-standard.MuiAlert-colorWarning': {
              backgroundColor: c.warningContainer,
              color: c.onWarningContainer,
            },
            '&.MuiAlert-standard.MuiAlert-colorSuccess': {
              backgroundColor: c.successContainer,
              color: c.onSuccessContainer,
            },
            '&.MuiAlert-standard.MuiAlert-colorInfo': {
              backgroundColor: c.surfaceContainerHigh,
              color: c.onSurface,
              border: `1px solid ${c.outlineVariant}`,
            },
          },
        },
      },
      MuiAccordion: {
        defaultProps: {
          disableGutters: true,
          elevation: 0,
        },
        styleOverrides: {
          root: {
            borderRadius: '12px !important',
            backgroundColor: c.surfaceContainerLow,
            border: `1px solid ${c.outlineVariant}`,
            '&::before': { display: 'none' },
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            paddingBlock: 8,
            paddingInline: 14,
            gap: 10,
            '&.Mui-selected': {
              backgroundColor: c.secondaryContainer,
              color: c.onSecondaryContainer,
              fontWeight: 600,
              '&:hover': {
                backgroundColor: c.secondaryContainer,
              },
            },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            borderRadius: 8,
            backgroundColor: c.inverseSurface,
            color: c.inverseOnSurface,
            fontSize: '0.75rem',
            padding: '6px 10px',
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            height: 6,
            borderRadius: 9999,
            backgroundColor: c.surfaceContainerHighest,
          },
          bar: {
            borderRadius: 9999,
          },
        },
      },
      MuiDivider: {
        styleOverrides: {
          root: {
            borderColor: c.outlineVariant,
          },
        },
      },
    },
  });
}
