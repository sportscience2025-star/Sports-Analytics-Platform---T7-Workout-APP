/**
 * src/features/catalog/MultiParamFilterBar.tsx
 * Barra multi-filtro del catalogo esercizi con ricerca full-text, distretti muscolari annidati,
 * qualità neuromuscolare, livello, attrezzatura e pulsante per aggiunta nuovo esercizio.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Zero numeri magici, costanti in MAIUSCOLO.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import type { ExerciseLevel, ExerciseQuality } from '../../types/exercise';
import { LockNavIcon } from '../../components/layout/navigation-config';
import {
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

export interface MultiParamFilterBarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedMuscle: string;
  onMuscleChange: (muscle: string) => void;
  selectedLevel: string;
  onLevelChange: (level: string) => void;
  selectedEquipment: string;
  onEquipmentChange: (equipment: string) => void;
  selectedQuality: string;
  onQualityChange: (quality: string) => void;
  onOpenAddModal?: () => void;
  canAddCustomExercise?: boolean;
  onLockedAddClick?: () => void;
  onResetFilters: () => void;
  isFilterActive: boolean;
}

/**
 * Icona SVG lineare di spunta per le opzioni selezionate nei dropdown.
 *
 * @returns Elemento SVG geometrico
 */
const CheckSvgIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#818cf8"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const MUSCLE_GROUPS_NESTED = [
  {
    group: 'Pettorali',
    items: ['Pettorali', 'Pettorale Clavicolare', 'Pettorale Sternocostale', 'Pettorale Minore'],
  },
  {
    group: 'Dorsali & Schiena',
    items: ['Dorsali', 'Gran Dorsale', 'Erettori Spinali', 'Grande Rotondo', 'Romboidi', 'Trapezio', 'Sottospinato'],
  },
  {
    group: 'Spalle & Cingolo Scapolare',
    items: ['Deltoidi', 'Deltoide Anteriore', 'Deltoide Laterale', 'Deltoide Posteriore', 'Cuffia dei Rotatori'],
  },
  {
    group: 'Arti Inferiori',
    items: ['Quadricipiti', 'Ischiocrurali', 'Femorali', 'Glutei', 'Grande Gluteo', 'Medio Gluteo', 'Polpacci', 'Gastrocnemio', 'Soleo', 'Adduttori', 'Abduttori'],
  },
  {
    group: 'Braccia',
    items: ['Bicipiti', 'Bicipite Brachiale', 'Brachiale', 'Tricipiti', 'Capo Lungo Tricipite', 'Avambracci', 'Flessori Polso', 'Estensori Polso'],
  },
  {
    group: 'Core & Tronco',
    items: ['Core', 'Retto Addominale', 'Obliqui', 'Trasverso', 'Lombari'],
  },
];

const CANONICAL_EQUIPMENTS = [
  'Tutta',
  'Bilanciere',
  'Manubri',
  'Corpo Libero',
  'Macchine',
  'Cavi',
  'Kettlebell',
  'Elastici',
  'Altri Attrezzi',
];

const CANONICAL_LEVELS: Array<'Tutti' | ExerciseLevel> = [
  'Tutti',
  'Principiante',
  'Intermedio',
  'Avanzato',
  'Elite/Pro',
];

const CANONICAL_QUALITIES: Array<'Tutte' | ExerciseQuality> = [
  'Tutte',
  'Forza',
  'Ipertrofia',
  'Potenza',
  'Stabilità',
  'Resistenza',
];

/**
 * Componente Barra Filtri Multi-Parametro per il Catalogo.
 */
export const MultiParamFilterBar: React.FC<MultiParamFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  selectedMuscle,
  onMuscleChange,
  selectedLevel,
  onLevelChange,
  selectedEquipment,
  onEquipmentChange,
  selectedQuality,
  onQualityChange,
  onOpenAddModal,
  canAddCustomExercise = true,
  onLockedAddClick,
  onResetFilters,
  isFilterActive,
}) => {
  const [isMuscleOpen, setIsMuscleOpen] = useState<boolean>(false);
  const [isLevelOpen, setIsLevelOpen] = useState<boolean>(false);
  const [isEquipmentOpen, setIsEquipmentOpen] = useState<boolean>(false);
  const [isQualityOpen, setIsQualityOpen] = useState<boolean>(false);

  const [muscleSearch, setMuscleSearch] = useState<string>('');
  const muscleDropdownRef = useRef<HTMLDivElement>(null);
  const levelDropdownRef = useRef<HTMLDivElement>(null);
  const equipmentDropdownRef = useRef<HTMLDivElement>(null);
  const qualityDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (muscleDropdownRef.current && !muscleDropdownRef.current.contains(target)) {
        setIsMuscleOpen(false);
      }
      if (levelDropdownRef.current && !levelDropdownRef.current.contains(target)) {
        setIsLevelOpen(false);
      }
      if (equipmentDropdownRef.current && !equipmentDropdownRef.current.contains(target)) {
        setIsEquipmentOpen(false);
      }
      if (qualityDropdownRef.current && !qualityDropdownRef.current.contains(target)) {
        setIsQualityOpen(false);
      }
    };
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsMuscleOpen(false);
        setIsLevelOpen(false);
        setIsEquipmentOpen(false);
        setIsQualityOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, []);

  const filteredMuscleGroups = useMemo(() => {
    const q = muscleSearch.trim().toLowerCase();
    if (!q) return MUSCLE_GROUPS_NESTED;
    return MUSCLE_GROUPS_NESTED.map((group) => {
      const groupMatches = group.group.toLowerCase().includes(q);
      const items = groupMatches
        ? group.items
        : group.items.filter((item) => item.toLowerCase().includes(q));
      return { group: group.group, items };
    }).filter((group) => group.items.length > 0);
  }, [muscleSearch]);
  return (
    <div
      className="catalog-toolbar"
      style={{
        background: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.5rem',
        padding: '0.875rem 1rem',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.75rem',
        alignItems: 'center',
      }}
    >
      {/* Campo di ricerca full-text con icona lente SVG */}
      <div
        className="search-input-wrap"
        style={{
          position: 'relative',
          flex: '1 1 240px',
          minWidth: '200px',
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: '0.75rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: TEXT_MUTED_SAFE,
            display: 'flex',
            alignItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </span>
        <input
          type="text"
          aria-label="Cerca esercizio per nome o pattern motorio"
          className="search-input"
          placeholder="Cerca per nome o pattern motorio (es. Squat, Panca)..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          style={{
            width: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            boxSizing: 'border-box',
            background: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem 0.55rem 2.25rem',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
          }}
        />
      </div>

      {/* Dropdown Muscolo Target con Categorie Annidate e Ricerca Testuale Interna */}
      <div
        ref={muscleDropdownRef}
        style={{
          position: 'relative',
          flex: '1 1 180px',
        }}
      >
        <button
          type="button"
          aria-expanded={isMuscleOpen}
          aria-haspopup="listbox"
          aria-label="Filtra per muscolo target"
          onClick={() => setIsMuscleOpen((prev) => !prev)}
          title="Filtra per muscolo target o distretto anatomico con ricerca interna"
          style={{
            width: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: SURFACE_DARK_BG,
            border: isMuscleOpen ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem',
            color: selectedMuscle !== 'Tutti' ? '#9BA5F5' : TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            textAlign: 'left',
            fontWeight: selectedMuscle !== 'Tutti' ? 600 : 400,
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedMuscle === 'Tutti' ? 'Tutti i Muscoli' : selectedMuscle}
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              transform: isMuscleOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease',
              flexShrink: 0,
              marginLeft: '0.5rem',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {isMuscleOpen && (
          <div
            role="listbox"
            aria-label="Elenco distretti muscolari"
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              width: '280px',
              maxWidth: '90vw',
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '0.5rem',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.4)',
              zIndex: 100,
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '340px',
              overflow: 'hidden',
            }}
          >
            {/* Ricerca Testuale Interna */}
            <div
              style={{
                padding: '0.5rem',
                borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: SURFACE_DARK_BG,
              }}
            >
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  aria-label="Cerca distretto muscolare o capo"
                  autoFocus
                  placeholder="Cerca distretto o capo..."
                  value={muscleSearch}
                  onChange={(e) => setMuscleSearch(e.target.value)}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    boxSizing: 'border-box',
                    background: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    borderRadius: '0.25rem',
                    padding: '0.35rem 0.5rem 0.35rem 1.85rem',
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.8rem',
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: '0.5rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: TEXT_SECONDARY_CONTRAST,
                    pointerEvents: 'none',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </span>
              </div>
            </div>

            {/* Lista Opzioni con Categorie Annidate */}
            <div style={{ overflowY: 'auto', padding: '0.35rem 0' }}>
              <button
                type="button"
                role="option"
                aria-selected={selectedMuscle === 'Tutti'}
                onClick={() => {
                  onMuscleChange('Tutti');
                  setIsMuscleOpen(false);
                  setMuscleSearch('');
                }}
                style={{
                  width: '100%',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  textAlign: 'left',
                  background: selectedMuscle === 'Tutti' ? 'rgba(94, 106, 210, 0.18)' : 'transparent',
                  color: selectedMuscle === 'Tutti' ? '#A5B4FC' : TEXT_PRIMARY_CONTRAST,
                  border: 'none',
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  fontWeight: selectedMuscle === 'Tutti' ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>Tutti i Muscoli</span>
                {selectedMuscle === 'Tutti' && (
                  <CheckSvgIcon />
                )}
              </button>

              {filteredMuscleGroups.map((group) => (
                <div key={group.group} style={{ marginTop: '0.35rem' }}>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      color: TEXT_MUTED_SAFE,
                      padding: '0.25rem 0.75rem 0.15rem 0.75rem',
                    }}
                  >
                    {group.group}
                  </div>
                  {group.items.map((item) => {
                    const isSelected = selectedMuscle === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onMuscleChange(item);
                          setIsMuscleOpen(false);
                          setMuscleSearch('');
                        }}
                        style={{
                          width: '100%',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          textAlign: 'left',
                          background: isSelected ? 'rgba(94, 106, 210, 0.18)' : 'transparent',
                          color: isSelected ? '#A5B4FC' : TEXT_SECONDARY_CONTRAST,
                          border: 'none',
                          padding: '0.35rem 0.75rem 0.35rem 1.15rem',
                          fontSize: '0.8rem',
                          fontWeight: isSelected ? 700 : 400,
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span>{item}</span>
                        {isSelected && (
                          <CheckSvgIcon />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}

              {filteredMuscleGroups.length === 0 && (
                <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                  Nessun muscolo o capo corrispondente
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Dropdown Livello Personalizzato Dark Cockpit */}
      <div ref={levelDropdownRef} style={{ position: 'relative', flex: '0 1 140px', minWidth: '130px' }}>
        <button
          type="button"
          aria-expanded={isLevelOpen}
          aria-haspopup="listbox"
          aria-label="Filtra per livello atletico"
          onClick={() => {
            setIsLevelOpen((prev) => !prev);
            setIsMuscleOpen(false);
            setIsEquipmentOpen(false);
            setIsQualityOpen(false);
          }}
          title="Filtra per livello atletico"
          style={{
            width: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: SURFACE_DARK_BG,
            border: isLevelOpen ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.35rem',
            cursor: 'pointer',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedLevel === 'Tutti' ? 'Tutti i Livelli' : selectedLevel}
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              flexShrink: 0,
              transform: isLevelOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s ease',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {isLevelOpen && (
          <div
            role="listbox"
            aria-label="Livelli atletici"
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              minWidth: '100%',
              width: 'max-content',
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '0.5rem',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.7), 0 8px 10px -6px rgba(0, 0, 0, 0.7)',
              zIndex: 60,
              padding: '0.35rem 0',
            }}
          >
            {CANONICAL_LEVELS.map((lvl) => {
              const isSelected = selectedLevel === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onLevelChange(lvl);
                    setIsLevelOpen(false);
                  }}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    textAlign: 'left',
                    background: isSelected ? 'rgba(94, 106, 210, 0.18)' : 'transparent',
                    color: isSelected ? '#A5B4FC' : TEXT_PRIMARY_CONTRAST,
                    border: 'none',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.825rem',
                    fontWeight: isSelected ? 700 : 400,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span>{lvl === 'Tutti' ? 'Tutti i Livelli' : lvl}</span>
                  {isSelected && <CheckSvgIcon />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Dropdown Attrezzatura Personalizzato Dark Cockpit */}
      <div ref={equipmentDropdownRef} style={{ position: 'relative', flex: '0 1 155px', minWidth: '145px' }}>
        <button
          type="button"
          aria-expanded={isEquipmentOpen}
          aria-haspopup="listbox"
          aria-label="Filtra per attrezzatura disponibile"
          onClick={() => {
            setIsEquipmentOpen((prev) => !prev);
            setIsMuscleOpen(false);
            setIsLevelOpen(false);
            setIsQualityOpen(false);
          }}
          title="Filtra per attrezzatura disponibile"
          style={{
            width: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: SURFACE_DARK_BG,
            border: isEquipmentOpen ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.35rem',
            cursor: 'pointer',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedEquipment === 'Tutta' ? 'Ogni attrezzo' : selectedEquipment}
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              flexShrink: 0,
              transform: isEquipmentOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s ease',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {isEquipmentOpen && (
          <div
            role="listbox"
            aria-label="Attrezzature disponibili"
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              minWidth: '100%',
              width: 'max-content',
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '0.5rem',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.7), 0 8px 10px -6px rgba(0, 0, 0, 0.7)',
              zIndex: 60,
              padding: '0.35rem 0',
              maxHeight: '260px',
              overflowY: 'auto',
            }}
          >
            {CANONICAL_EQUIPMENTS.map((eq) => {
              const isSelected = selectedEquipment === eq;
              return (
                <button
                  key={eq}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onEquipmentChange(eq);
                    setIsEquipmentOpen(false);
                  }}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    textAlign: 'left',
                    background: isSelected ? 'rgba(94, 106, 210, 0.18)' : 'transparent',
                    color: isSelected ? '#A5B4FC' : TEXT_PRIMARY_CONTRAST,
                    border: 'none',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.825rem',
                    fontWeight: isSelected ? 700 : 400,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span>{eq === 'Tutta' ? 'Tutta Attrezzatura' : eq}</span>
                  {isSelected && <CheckSvgIcon />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Dropdown Qualità Neuromuscolare Personalizzato Dark Cockpit */}
      <div ref={qualityDropdownRef} style={{ position: 'relative', flex: '0 1 145px', minWidth: '135px' }}>
        <button
          type="button"
          aria-expanded={isQualityOpen}
          aria-haspopup="listbox"
          aria-label="Filtra per qualità neuromuscolare"
          onClick={() => {
            setIsQualityOpen((prev) => !prev);
            setIsMuscleOpen(false);
            setIsLevelOpen(false);
            setIsEquipmentOpen(false);
          }}
          title="Filtra per qualità neuromuscolare"
          style={{
            width: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: SURFACE_DARK_BG,
            border: isQualityOpen ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.35rem',
            cursor: 'pointer',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedQuality === 'Tutte' ? 'Tutte le Qualità' : selectedQuality}
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              flexShrink: 0,
              transform: isQualityOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s ease',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {isQualityOpen && (
          <div
            role="listbox"
            aria-label="Qualità neuromuscolari"
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              minWidth: '100%',
              width: 'max-content',
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '0.5rem',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.7), 0 8px 10px -6px rgba(0, 0, 0, 0.7)',
              zIndex: 60,
              padding: '0.35rem 0',
            }}
          >
            {CANONICAL_QUALITIES.map((q) => {
              const isSelected = selectedQuality === q;
              return (
                <button
                  key={q}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onQualityChange(q);
                    setIsQualityOpen(false);
                  }}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    textAlign: 'left',
                    background: isSelected ? 'rgba(94, 106, 210, 0.18)' : 'transparent',
                    color: isSelected ? '#A5B4FC' : TEXT_PRIMARY_CONTRAST,
                    border: 'none',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.825rem',
                    fontWeight: isSelected ? 700 : 400,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span>{q === 'Tutte' ? 'Tutte le Qualità' : q}</span>
                  {isSelected && <CheckSvgIcon />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pulsante Reset Filtri (visibile solo se attivi) */}
      {isFilterActive && (
        <button
          type="button"
          onClick={onResetFilters}
          title="Ripristina tutti i filtri"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem',
            color: ERROR_TEXT_SAFE,
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
          <span>Reset</span>
        </button>
      )}

      {/* Pulsante Aggiunta Nuovo Esercizio (protetto per Tier 2/3) */}
      {(onOpenAddModal || onLockedAddClick) && (
        <button
          type="button"
          onClick={canAddCustomExercise ? onOpenAddModal : onLockedAddClick}
          title={
            canAddCustomExercise
              ? 'Aggiungi manualmente un nuovo esercizio'
              : 'Funzionalità riservata ai piani Pro ed Elite'
          }
          style={{
            background: canAddCustomExercise ? SUCCESS_TEXT_SAFE : INFO_SURFACE_BG,
            border: canAddCustomExercise ? 'none' : `1px solid ${INFO_BORDER_COLOR}`,
            borderRadius: '0.375rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.55rem 0.95rem',
            color: canAddCustomExercise ? SURFACE_DARK_BG : INFO_TEXT_SAFE,
            fontSize: '0.85rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            marginLeft: 'auto',
          }}
        >
          {canAddCustomExercise ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          ) : (
            <LockNavIcon />
          )}
          <span>{canAddCustomExercise ? 'Aggiungi' : 'Aggiungi (Pro)'}</span>
        </button>
      )}
    </div>
  );
};
