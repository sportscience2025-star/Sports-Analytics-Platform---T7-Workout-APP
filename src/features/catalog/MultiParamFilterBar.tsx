/**
 * src/features/catalog/MultiParamFilterBar.tsx
 * Scopo: Facade della barra multi-filtro del catalogo esercizi (ricerca full-text,
 *        distretti muscolari annidati, livello, attrezzatura, qualita neuromuscolare
 *        e pulsante di aggiunta esercizio).
 * Usato da: src/features/catalog/index.ts, src/features/catalog/CatalogView.tsx.
 * Dipende da: React, navigation-config.tsx (LockNavIcon), ui-state-utils.ts, filter-bar/.
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { LockNavIcon } from '../../components/layout/navigation-config';
import {
  ACCENT_CYAN,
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
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import {
  CatalogFilterDropdown,
  DEFAULT_ALL_EQUIPMENT,
  DEFAULT_ALL_LEVELS,
  DEFAULT_ALL_MUSCLES,
  DEFAULT_ALL_QUALITIES,
  EQUIPMENT_DROPDOWN_MAX_HEIGHT_PX,
  EQUIPMENT_FILTER_OPTIONS,
  LEVEL_FILTER_OPTIONS,
  PlusSvgIcon,
  QUALITY_FILTER_OPTIONS,
  ResetCloseSvgIcon,
  SearchSvgIcon,
  filterMuscleGroupsByQuery,
} from './filter-bar';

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

type OpenDropdownKey = 'muscle' | 'level' | 'equipment' | 'quality' | null;

/**
 * Componente barra filtri multi-parametro per il catalogo esercizi.
 * Gestisce ricerca full-text, quattro dropdown accessibili coordinati e azioni reset/aggiungi.
 *
 * @param props - Stato dei filtri correnti e relative callback di aggiornamento
 * @returns Toolbar multi-filtro responsiva con target tattili >= 44px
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
  const [openDropdown, setOpenDropdown] = useState<OpenDropdownKey>(null);
  const [muscleSearch, setMuscleSearch] = useState<string>('');
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);

  const muscleDropdownRef = useRef<HTMLDivElement>(null);
  const levelDropdownRef = useRef<HTMLDivElement>(null);
  const equipmentDropdownRef = useRef<HTMLDivElement>(null);
  const qualityDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent): void => {
      const target = event.target as Node;
      const isInsideAny =
        Boolean(muscleDropdownRef.current?.contains(target)) ||
        Boolean(levelDropdownRef.current?.contains(target)) ||
        Boolean(equipmentDropdownRef.current?.contains(target)) ||
        Boolean(qualityDropdownRef.current?.contains(target));
      if (!isInsideAny) setOpenDropdown(null);
    };
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, []);

  const filteredMuscleGroups = useMemo(() => filterMuscleGroupsByQuery(muscleSearch), [muscleSearch]);

  /** Attiva o chiude uno specifico dropdown chiudendo automaticamente gli altri. */
  const toggleDropdown = (key: Exclude<OpenDropdownKey, null>): void => {
    setOpenDropdown((prev) => (prev === key ? null : key));
  };

  return (
    <div
      className="catalog-toolbar"
      style={{ background: SURFACE_CARD_BG, border: `1px solid ${SURFACE_BORDER_SUBTLE}`, borderRadius: '0.5rem', padding: '0.875rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}
    >
      {/* Campo di ricerca full-text con icona lente SVG */}
      <div className="search-input-wrap" style={{ position: 'relative', flex: '1 1 240px', minWidth: '200px' }}>
        <span style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: TEXT_MUTED_SAFE, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
          <SearchSvgIcon size={15} />
        </span>
        <input
          type="text"
          aria-label="Cerca esercizio per nome o pattern motorio"
          placeholder="Cerca per nome o pattern motorio (es. Squat, Panca)..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          style={{
            width: '100%',
            maxWidth: '100%',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            boxSizing: 'border-box',
            background: SURFACE_DARK_BG,
            border: isSearchFocused
              ? `1px solid ${ACCENT_CYAN}`
              : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.375rem',
            padding: '0.55rem 0.75rem 0.55rem 2.25rem',
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.85rem',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            ...getCommonFocusStyle(isSearchFocused),
          }}
        />
      </div>

      <CatalogFilterDropdown
        dropdownRef={muscleDropdownRef}
        containerStyle={{ flex: '1 1 180px' }}
        isOpen={openDropdown === 'muscle'}
        onToggle={() => toggleDropdown('muscle')}
        buttonLabel={selectedMuscle === DEFAULT_ALL_MUSCLES ? 'Tutti i Muscoli' : selectedMuscle}
        buttonAriaLabel="Filtra per muscolo target"
        buttonTitle="Filtra per muscolo target o distretto anatomico con ricerca interna"
        listboxAriaLabel="Elenco distretti muscolari"
        selectedValue={selectedMuscle}
        onSelect={(value) => { onMuscleChange(value); setOpenDropdown(null); setMuscleSearch(''); }}
        groups={filteredMuscleGroups}
        allOptionValue={DEFAULT_ALL_MUSCLES}
        allOptionLabel="Tutti i Muscoli"
        highlightActiveSelection={true}
        searchQuery={muscleSearch}
        onSearchChange={setMuscleSearch}
        searchPlaceholder="Cerca distretto o capo..."
        searchAriaLabel="Cerca distretto muscolare o capo"
        emptySearchMessage="Nessun muscolo o capo corrispondente"
      />

      <CatalogFilterDropdown
        dropdownRef={levelDropdownRef}
        containerStyle={{ flex: '0 1 140px', minWidth: '130px' }}
        isOpen={openDropdown === 'level'}
        onToggle={() => toggleDropdown('level')}
        buttonLabel={selectedLevel === DEFAULT_ALL_LEVELS ? 'Tutti i Livelli' : selectedLevel}
        buttonAriaLabel="Filtra per livello atletico"
        buttonTitle="Filtra per livello atletico"
        listboxAriaLabel="Livelli atletici"
        selectedValue={selectedLevel}
        onSelect={(value) => { onLevelChange(value); setOpenDropdown(null); }}
        options={LEVEL_FILTER_OPTIONS}
      />

      <CatalogFilterDropdown
        dropdownRef={equipmentDropdownRef}
        containerStyle={{ flex: '0 1 155px', minWidth: '145px' }}
        isOpen={openDropdown === 'equipment'}
        onToggle={() => toggleDropdown('equipment')}
        buttonLabel={selectedEquipment === DEFAULT_ALL_EQUIPMENT ? 'Ogni attrezzo' : selectedEquipment}
        buttonAriaLabel="Filtra per attrezzatura disponibile"
        buttonTitle="Filtra per attrezzatura disponibile"
        listboxAriaLabel="Attrezzature disponibili"
        selectedValue={selectedEquipment}
        onSelect={(value) => { onEquipmentChange(value); setOpenDropdown(null); }}
        options={EQUIPMENT_FILTER_OPTIONS}
        maxHeightPx={EQUIPMENT_DROPDOWN_MAX_HEIGHT_PX}
      />

      <CatalogFilterDropdown
        dropdownRef={qualityDropdownRef}
        containerStyle={{ flex: '0 1 145px', minWidth: '135px' }}
        isOpen={openDropdown === 'quality'}
        onToggle={() => toggleDropdown('quality')}
        buttonLabel={selectedQuality === DEFAULT_ALL_QUALITIES ? 'Tutte le Qualità' : selectedQuality}
        buttonAriaLabel="Filtra per qualità neuromuscolare"
        buttonTitle="Filtra per qualità neuromuscolare"
        listboxAriaLabel="Qualità neuromuscolari"
        selectedValue={selectedQuality}
        onSelect={(value) => { onQualityChange(value); setOpenDropdown(null); }}
        options={QUALITY_FILTER_OPTIONS}
      />

      {isFilterActive && (
        <button
          type="button"
          onClick={onResetFilters}
          title="Ripristina tutti i filtri"
          style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, background: ERROR_SURFACE_BG, border: `1px solid ${ERROR_BORDER_COLOR}`, borderRadius: '0.375rem', padding: '0.55rem 0.75rem', color: ERROR_TEXT_SAFE, fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
        >
          <ResetCloseSvgIcon />
          <span>Reset</span>
        </button>
      )}

      {(onOpenAddModal || onLockedAddClick) && (
        <button
          type="button"
          onClick={canAddCustomExercise ? onOpenAddModal : onLockedAddClick}
          title={canAddCustomExercise ? 'Aggiungi manualmente un nuovo esercizio' : 'Funzionalità riservata ai piani Pro ed Elite'}
          style={{ background: canAddCustomExercise ? SUCCESS_TEXT_SAFE : INFO_SURFACE_BG, border: canAddCustomExercise ? 'none' : `1px solid ${INFO_BORDER_COLOR}`, borderRadius: '0.375rem', minHeight: `${MIN_TOUCH_TARGET_PX}px`, padding: '0.55rem 0.95rem', color: canAddCustomExercise ? SURFACE_DARK_BG : INFO_TEXT_SAFE, fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto' }}
        >
          {canAddCustomExercise ? <PlusSvgIcon /> : <LockNavIcon />}
          <span>{canAddCustomExercise ? 'Aggiungi' : 'Aggiungi (Pro)'}</span>
        </button>
      )}
    </div>
  );
};
