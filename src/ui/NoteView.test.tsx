import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category } from '../domain/categories';
import { byManual, sortOpen } from '../domain/sort';
import { STORES } from '../domain/stores';
import { NoteStoreProvider } from '../state/context';
import type { NoteActions, NoteState } from '../state/noteStore';
import { useUi } from '../state/uiStore';
import { makeStore } from '../test/helpers';
import { NoteView } from './NoteView';
import { SettingsSheet } from './SettingsSheet';

// Lines settle quickly here. A tap right after they moved is taken, as before,
// unless a test sets how long it should be dropped for.
const motion = vi.hoisted(() => ({ aim: 0 }));
vi.mock('./motion', async (original) => ({
  ...(await original<typeof import('./motion')>()),
  SETTLE_MS: 150,
  get AIM_MS() {
    return motion.aim;
  },
}));

beforeEach(() => {
  motion.aim = 0;
  useUi.setState({
    focusId: null,
    hold: null,
    storeId: null,
    fallbackStoreId: null,
    sectionStores: {},
    quickAddSectionId: null,
    selection: null,
    hiddenStoreHints: [],
    showQuickAdd: true,
    collapsedSections: [],
    freshIds: [],
  });
});

async function setup(
  seed?: (note: NoteState & NoteActions, sectionId: string) => void,
  withSettings = false,
) {
  const { store } = await makeStore();
  const sectionId = store.getState().addSection('Grocery List');
  store.getState().setStoreSort(sectionId, true);
  seed?.(store.getState(), sectionId);
  render(
    <NoteStoreProvider value={store}>
      <NoteView
        header={
          withSettings ? (
            <SettingsSheet loadPeople={async () => []} invite={async () => true} onSignOut={() => {}} />
          ) : undefined
        }
      />
    </NoteStoreProvider>,
  );
  return { store, sectionId, user: userEvent.setup() };
}

// The store is chosen in the section's ⋯ menu.
async function chooseStore(user: ReturnType<typeof userEvent.setup>, name: string, section = 'Grocery List') {
  await user.click(screen.getByRole('button', { name: `Alternativ för ${section}` }));
  await user.click(await screen.findByRole('menuitemradio', { name }));
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
}

const fields = () => screen.queryAllByRole('textbox', { name: 'Vara' }) as HTMLTextAreaElement[];
const lines = () => fields().map((el) => el.value);
const seedAC = (note: NoteState & NoteActions, sectionId: string) => {
  note.addItems(sectionId, ['A', 'C']);
};

describe('editing', () => {
  it('shows items in manual order', async () => {
    await setup(seedAC);
    expect(lines()).toEqual(['A', 'C']);
  });

  it('opens a focused line below on Enter and keeps what is typed there', async () => {
    const { store, user } = await setup(seedAC);
    await user.type(fields()[0], '{Enter}');
    expect(lines()).toEqual(['A', '', 'C']);
    expect(document.activeElement).toBe(fields()[1]);
    await user.keyboard('B');
    await user.tab();
    expect(lines()).toEqual(['A', 'B', 'C']);
    expect(sortOpen(store.getState().items, null).map((i) => i.text)).toEqual(['A', 'B', 'C']);
  });

  it('deletes an empty line on Backspace and focuses the line above', async () => {
    const { user } = await setup(seedAC);
    await user.type(fields()[0], '{Enter}');
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual(['A', 'C']);
    expect(document.activeElement).toBe(fields()[0]);
  });

  it('removes an empty line when it loses focus', async () => {
    const { store, user } = await setup(seedAC);
    await user.type(fields()[0], '{Enter}');
    await user.click(document.body);
    expect(lines()).toEqual(['A', 'C']);
    expect(store.getState().items).toHaveLength(2);
  });

  it('offers a row to tap in a list with nothing open, and only then', async () => {
    const { store, user } = await setup(seedAC);
    const add = () => screen.queryByRole('button', { name: 'Lägg till vara i Grocery List' });
    expect(add()).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await user.click(screen.getByRole('checkbox', { name: 'Markera C' }));
    await waitFor(() => expect(add()).toHaveTextContent('Lägg till'), { timeout: 3000 });
    await user.click(add()!);
    expect(document.activeElement).toBe(fields()[0]);
    await user.keyboard('Z');
    await user.tab();
    expect(sortOpen(store.getState().items, null).map((i) => i.text)).toEqual(['Z']);
  });

  it('offers the row in a brand new empty list too', async () => {
    const { store } = await setup();
    act(() => {
      store.getState().addSection('Gifts');
    });
    expect(screen.getByRole('button', { name: 'Lägg till vara i Gifts' })).toBeInTheDocument();
  });

  it('moves focus between lines with the arrow keys', async () => {
    const { user } = await setup(seedAC);
    await user.click(fields()[0]);
    fields()[0].setSelectionRange(1, 1);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(fields()[1]);
  });
});

describe('checking off', () => {
  // A toggled line stays put for a moment (SETTLE_MS) before it changes group.
  const settled = { timeout: 3000 };

  it('moves a checked item to Done and back when the Done item is tapped', async () => {
    const { user } = await setup(seedAC);
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await waitFor(() => expect(lines()).toEqual(['C']), settled);
    await user.click(screen.getByRole('checkbox', { name: 'Avmarkera A' }));
    await waitFor(() => expect(lines()).toEqual(['A', 'C']), settled);
    expect(screen.queryByRole('checkbox', { name: 'Avmarkera A' })).toBeNull();
  });

  it('keeps a checked line in place, ticked, until the taps stop', async () => {
    const { store, user } = await setup(seedAC);
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    expect(store.getState().items.find((i) => i.text === 'A')?.checked).toBe(true);
    expect(lines()).toEqual(['A', 'C']);
    expect(screen.getByRole('checkbox', { name: 'Avmarkera A' })).toBeChecked();
  });

  it('unchecks a line again when it is tapped before it has moved', async () => {
    const { store, user } = await setup(seedAC);
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await user.click(screen.getByRole('checkbox', { name: 'Avmarkera A' }));
    expect(store.getState().items.find((i) => i.text === 'A')?.checked).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(lines()).toEqual(['A', 'C']);
  });

  // C has slid up to where A was: a tap arriving now was aimed at A.
  it('drops a tap that lands just as the lines have moved, and takes the next one', async () => {
    motion.aim = 400;
    const { store, user } = await setup(seedAC);
    const checked = (text: string) => store.getState().items.find((i) => i.text === text)?.checked;
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await waitFor(() => expect(lines()).toEqual(['C']), settled);
    await user.click(screen.getByRole('checkbox', { name: 'Markera C' }));
    expect(checked('C')).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    await user.click(screen.getByRole('checkbox', { name: 'Markera C' }));
    expect(checked('C')).toBe(true);
  });

  it('drops a tap in the done group too, when a change from elsewhere moved the lines', async () => {
    motion.aim = 400;
    const { store, user } = await setup((note, sectionId) => note.addItems(sectionId, ['A', 'B', 'C']));
    const item = (text: string) => store.getState().items.find((i) => i.text === text)!;
    act(() => store.getState().checkItem(item('A').id, null));
    await new Promise((resolve) => setTimeout(resolve, 450));
    // The other phone ticks B: it joins the done group above A.
    act(() => store.getState().checkItem(item('B').id, null));
    await user.click(screen.getByRole('checkbox', { name: 'Avmarkera A' }));
    expect(item('A').checked).toBe(true);
    await user.click(screen.getByRole('checkbox', { name: 'Markera C' }));
    expect(item('C').checked).toBe(false);
  });

  it('keeps an unchecked Done line in place until the taps stop', async () => {
    const { store, user } = await setup(seedAC);
    act(() => {
      for (const item of store.getState().items) store.getState().checkItem(item.id, null);
    });
    await user.click(screen.getByRole('checkbox', { name: 'Avmarkera A' }));
    expect(store.getState().items.find((i) => i.text === 'A')?.checked).toBe(false);
    expect(lines()).toEqual([]);
    expect(screen.getByRole('checkbox', { name: 'Markera A' })).not.toBeChecked();
    await waitFor(() => expect(lines()).toEqual(['A']), settled);
  });

  it('clears Done items after asking', async () => {
    const { store, user } = await setup(seedAC);
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await user.click(await screen.findByRole('button', { name: 'Rensa klara' }, settled));
    expect(store.getState().items).toHaveLength(2);
    await user.click(await screen.findByRole('button', { name: 'Rensa' }));
    expect(store.getState().items.map((i) => i.text)).toEqual(['C']);
    expect(screen.queryByRole('button', { name: 'Rensa klara' })).toBeNull();
  });

  it('backs out of clearing with Avbryt', async () => {
    const { store, user } = await setup(seedAC);
    await user.click(screen.getByRole('checkbox', { name: 'Markera A' }));
    await user.click(await screen.findByRole('button', { name: 'Rensa klara' }, settled));
    await user.click(await screen.findByRole('button', { name: 'Avbryt' }));
    expect(store.getState().items).toHaveLength(2);
  });
});

describe('store order', () => {
  // Written against whatever the first store is, so the tests still hold when
  // Task 15 replaces the example stores with the real ones.
  const STORE = STORES[0];
  const TAGGED: [string, Category][] = [
    ['Ice', 'frozen'],
    ['Milk', 'dairy'],
    ['Apple', 'produce'],
  ];
  const inStoreOrder = [...TAGGED]
    .sort((a, b) => STORE.baseline.indexOf(a[1]) - STORE.baseline.indexOf(b[1]))
    .map(([text]) => text);

  const seedTagged = (note: NoteState & NoteActions, sectionId: string) => {
    const [ice, milk, , apple] = note.addItems(sectionId, ['Ice', 'Milk', 'New', 'Apple']);
    note.setCategory(ice, 'frozen', 'Ice');
    note.setCategory(milk, 'dairy', 'Milk');
    note.setCategory(apple, 'produce', 'Apple');
  };

  it('sorts by the chosen store and returns to manual order with No store', async () => {
    const { user } = await setup(seedTagged);
    expect(lines()).toEqual(['Ice', 'Milk', 'New', 'Apple']);
    const grocery = screen.getByRole('region', { name: 'Grocery List' });
    expect(within(grocery).queryByText(STORE.name)).toBeNull();
    expect(within(grocery).getByText('Ingen butik vald')).toBeInTheDocument();
    await chooseStore(user, STORE.name);
    expect(lines()).toEqual(['New', ...inStoreOrder]);
    // The chosen store is named beside the menu button, since the menu is closed.
    expect(within(grocery).getByText(STORE.name)).toBeInTheDocument();
    await chooseStore(user, 'Ingen butik');
    expect(lines()).toEqual(['Ice', 'Milk', 'New', 'Apple']);
    expect(within(grocery).queryByText(STORE.name)).toBeNull();
    expect(within(grocery).getByText('Ingen butik vald')).toBeInTheDocument();
  });

  it('hides and shows the store text from the menu, per list', async () => {
    const { user } = await setup(seedAC);
    const grocery = screen.getByRole('region', { name: 'Grocery List' });
    await user.click(screen.getByRole('button', { name: 'Alternativ för Grocery List' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Dölj fält' }));
    await waitFor(() => expect(within(grocery).queryByText('Ingen butik vald')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Alternativ för Grocery List' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Dölj fält' }));
    expect(await within(grocery).findByText('Ingen butik vald')).toBeInTheDocument();
  });

  it('records the chosen store on a checked item', async () => {
    const { store, user } = await setup(seedTagged);
    await chooseStore(user, STORE.name);
    await user.click(screen.getByRole('checkbox', { name: 'Markera Milk' }));
    expect(store.getState().items.find((i) => i.text === 'Milk')?.checked_store).toBe(STORE.id);
  });

  it('sorts by store per list: choosing one in a list leaves the others alone', async () => {
    const { store, user } = await setup(seedAC);
    act(() => {
      store.getState().addSection('Gifts');
    });
    await chooseStore(user, STORE.name);
    const gifts = store.getState().sections.find((s) => s.title === 'Gifts')!;
    expect(useUi.getState().sectionStores).not.toHaveProperty(gifts.id);
    expect(gifts.store_sort).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Alternativ för Gifts' }));
    expect(await screen.findByRole('menuitemradio', { name: 'Ingen butik' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Sortera efter butik' })).toBeNull();
  });

  it('has no row of store buttons under the section title', async () => {
    await setup(seedAC);
    expect(screen.queryByRole('group', { name: 'Butik' })).toBeNull();
  });
});

describe('keyboard', () => {
  const viewport = (height: number, offsetTop: number) => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'visualViewport', {
      value: { height, offsetTop, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  };
  const shell = () => screen.getByRole('main').parentElement as HTMLElement;
  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
  });

  it('fills the visible area, wherever iOS has panned it, while typing', async () => {
    viewport(500, 120);
    const { user } = await setup();
    await user.click(screen.getByRole('textbox', { name: 'Lägg till vara' }));
    await waitFor(() => expect(shell().style.height).toBe('500px'));
    expect(shell().style.top).toBe('120px');
  });

  it('fills the screen when no field has focus, even if the viewport differs', async () => {
    viewport(740, 0);
    await setup();
    expect(shell().style.height).toBe('');
    expect(shell().style.top).toBe('0px');
    expect(shell().style.bottom).toBe('0px');
  });

  it('ignores the negative offset of a top overscroll', async () => {
    viewport(500, -80);
    const { user } = await setup();
    await user.click(screen.getByRole('textbox', { name: 'Lägg till vara' }));
    await waitFor(() => expect(shell().style.height).toBe('500px'));
    expect(shell().style.top).toBe('0px');
  });
});

describe('add-item bar setting', () => {
  it('can be hidden', async () => {
    await setup();
    expect(screen.getByRole('textbox', { name: 'Lägg till vara' })).toBeInTheDocument();
    act(() => useUi.getState().setShowQuickAdd(false));
    expect(screen.queryByRole('textbox', { name: 'Lägg till vara' })).toBeNull();
    act(() => useUi.getState().setShowQuickAdd(true));
    expect(screen.getByRole('textbox', { name: 'Lägg till vara' })).toBeInTheDocument();
  });
});

describe('empty state', () => {
  it('invites to create the first list when there are none', async () => {
    const { store, sectionId, user } = await setup();
    act(() => {
      store.getState().deleteSection(sectionId);
    });
    expect(screen.getByText('Inga listor än')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Ny lista' })).toHaveLength(0);
    expect(screen.queryByRole('textbox', { name: 'Lägg till vara' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Skapa lista' }));
    expect(store.getState().sections).toHaveLength(1);
    expect(screen.queryByText('Inga listor än')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Listrubrik' }));
  });

  it('is not shown while there are lists', async () => {
    await setup();
    expect(screen.queryByText('Inga listor än')).toBeNull();
  });
});

describe('sections', () => {
  it('adds a section and focuses its title', async () => {
    const { store, user } = await setup();
    // Two of them: the glass pill at the top and the one under the lists.
    await user.click(screen.getAllByRole('button', { name: 'Ny lista' }).at(-1)!);
    expect(store.getState().sections).toHaveLength(2);
    const titles = screen.getAllByRole('textbox', { name: 'Listrubrik' });
    expect(document.activeElement).toBe(titles[1]);
    await user.keyboard('Gifts');
    await user.tab();
    expect(store.getState().sections.map((s) => s.title)).toContain('Gifts');
  });
});
describe('reordering', () => {
  const rows = () => Array.from(document.querySelectorAll('[data-draggable]'));

  it('allows dragging in manual order only', async () => {
    const { user } = await setup(seedAC);
    expect(rows()).toHaveLength(2);
    expect(rows().every((row) => row.getAttribute('data-draggable') === 'true')).toBe(true);
    await chooseStore(user, STORES[0].name);
    expect(rows().every((row) => row.getAttribute('data-draggable') === 'false')).toBe(true);
  });

  const ghost = () => document.querySelector('[data-drag-ghost]');
  const ghostText = () =>
    Array.from(ghost()?.querySelectorAll('textarea') ?? []).map((el) => el.value);

  it('lifts a copy of a held line and marks the place it came from', async () => {
    await setup(seedAC);
    const [a, c] = rows();
    fireEvent.touchStart(a, { touches: [{ clientX: 20, clientY: 20 }] });
    await waitFor(() => expect(ghostText()).toEqual(['A']), { timeout: 2000 });
    expect(a).toHaveAttribute('data-drag-placeholder');
    expect(c).not.toHaveAttribute('data-drag-placeholder');
    expect(document.documentElement).toHaveAttribute('data-dragging');

    fireEvent.touchEnd(a);
    await waitFor(() => expect(ghost()).toBeNull());
    expect(a).not.toHaveAttribute('data-drag-placeholder');
    expect(document.documentElement).not.toHaveAttribute('data-dragging');
  });

  it('lifts a copy of a whole list dragged by its title', async () => {
    const { store } = await setup(seedAC);
    act(() => void store.getState().addSection('Gifts'));
    const title = screen.getAllByRole('textbox', { name: 'Listrubrik' })[0];
    const list = title.closest('section')!;
    fireEvent.mouseDown(title, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 20, clientY: 40 });
    await waitFor(() => expect(ghostText()).toEqual(['Grocery List', 'A', 'C']));
    expect(list).toHaveAttribute('data-drag-placeholder');
    expect(document.documentElement).toHaveAttribute('data-dragging');

    fireEvent.mouseUp(document);
    await waitFor(() => expect(ghost()).toBeNull());
    expect(list).not.toHaveAttribute('data-drag-placeholder');
    expect(document.documentElement).not.toHaveAttribute('data-dragging');
  });

  // A line picked up again while it is still settling from the last drop is hidden and shifted.
  it('shows the lifted copy even when the line was hidden as it was picked up', async () => {
    await setup(seedAC);
    const a = rows()[0] as HTMLElement;
    a.style.opacity = '0';
    a.style.transform = 'translate3d(0px, 30px, 0)';
    fireEvent.touchStart(a, { touches: [{ clientX: 20, clientY: 20 }] });
    await waitFor(() => expect(ghost()).not.toBeNull(), { timeout: 2000 });
    const copy = ghost()!.firstElementChild as HTMLElement;
    expect(copy.style.opacity).toBe('');
    expect(copy.style.transform).toBe('');
    fireEvent.touchEnd(a);
    await waitFor(() => expect(ghost()).toBeNull());
  });

  it('leaves the lifted copy out of what a screen reader finds', async () => {
    await setup(seedAC);
    fireEvent.touchStart(rows()[0], { touches: [{ clientX: 20, clientY: 20 }] });
    await waitFor(() => expect(ghost()).not.toBeNull(), { timeout: 2000 });
    expect(lines()).toEqual(['A', 'C']);
    fireEvent.touchEnd(rows()[0]);
    await waitFor(() => expect(ghost()).toBeNull());
  });
});

describe('selecting several items', () => {
  const seedABCD = (note: NoteState & NoteActions, sectionId: string) => {
    note.addItems(sectionId, ['A', 'B', 'C', 'D']);
  };
  const row = (text: string) =>
    fields().find((el) => el.value === text)!.closest('[data-draggable]') as HTMLElement;
  const selected = () =>
    fields()
      .filter((el) => el.closest('[data-selected="true"]'))
      .map((el) => el.value);

  it('selects a range with Shift-click and deletes it with one Backspace', async () => {
    const { store, user } = await setup(seedABCD);
    await user.click(fields()[0]);
    await user.keyboard('{Shift>}');
    await user.click(row('C'));
    await user.keyboard('{/Shift}');
    expect(selected()).toEqual(['A', 'B', 'C']);
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual(['D']);
    expect(store.getState().items.map((i) => i.text)).toEqual(['D']);
    expect(selected()).toEqual([]);
  });

  it('selects, without putting the cursor in a line, when the text itself is Shift- or Cmd-clicked', async () => {
    const { user } = await setup(seedABCD);
    await user.click(fields()[0]);
    await user.keyboard('{Shift>}');
    await user.click(fields()[2]);
    await user.keyboard('{/Shift}');
    expect(selected()).toEqual(['A', 'B', 'C']);
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
    await user.keyboard('{Meta>}');
    await user.click(fields()[3]);
    await user.keyboard('{/Meta}');
    expect(selected()).toEqual(['A', 'B', 'C', 'D']);
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual([]);
  });

  it('adds and removes single lines with Cmd-click and deletes with Delete', async () => {
    const { user } = await setup(seedABCD);
    await user.keyboard('{Meta>}');
    await user.click(row('A'));
    await user.click(row('C'));
    expect(selected()).toEqual(['A', 'C']);
    await user.click(row('A'));
    await user.keyboard('{/Meta}');
    expect(selected()).toEqual(['C']);
    await user.keyboard('{Delete}');
    expect(lines()).toEqual(['A', 'B', 'D']);
  });

  it('extends and shrinks the selection with Shift and the arrow keys', async () => {
    const { user } = await setup(seedABCD);
    await user.click(fields()[0]);
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
    expect(selected()).toEqual(['A', 'B', 'C']);
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(selected()).toEqual(['A', 'B']);
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual(['C', 'D']);
  });

  it('selects the lines the mouse is dragged across', async () => {
    const { user } = await setup(seedABCD);
    fireEvent.mouseDown(row('B'), { button: 0 });
    fireEvent.mouseEnter(row('C'), { buttons: 1 });
    fireEvent.mouseEnter(row('D'), { buttons: 1 });
    fireEvent.mouseUp(window);
    expect(selected()).toEqual(['B', 'C', 'D']);
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual(['A']);
  });

  it('does not select when the mouse only moves over lines without a button held', async () => {
    await setup(seedABCD);
    fireEvent.mouseDown(row('B'), { button: 0 });
    fireEvent.mouseUp(window);
    fireEvent.mouseEnter(row('C'), { buttons: 0 });
    expect(selected()).toEqual([]);
  });

  it('clears the selection with Escape without deleting anything', async () => {
    const { user } = await setup(seedABCD);
    await user.click(fields()[0]);
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(selected()).toEqual(['A', 'B']);
    await user.keyboard('{Escape}');
    expect(selected()).toEqual([]);
    await user.keyboard('{Backspace}');
    expect(lines()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('clears the selection on an ordinary click and edits as usual', async () => {
    const { user } = await setup(seedABCD);
    await user.click(fields()[0]);
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await user.click(fields()[3]);
    expect(selected()).toEqual([]);
    await user.keyboard('!');
    await user.tab();
    expect(lines()).toEqual(['A', 'B', 'C', 'D!']);
  });

  it('keeps a selection inside one section', async () => {
    const { store, user } = await setup(seedABCD);
    act(() => {
      const gifts = store.getState().addSection('Gifts');
      store.getState().addItems(gifts, ['Lego']);
    });
    await user.keyboard('{Meta>}');
    await user.click(row('A'));
    await user.click(row('Lego'));
    await user.keyboard('{/Meta}');
    expect(selected()).toEqual(['Lego']);
  });
});

describe('editing the store order', () => {
  const openEditor = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Meny' }));
    await user.click(await screen.findByRole('button', { name: 'Ändra butikens gångar' }));
    return screen.findByRole('dialog', { name: 'Butikens ordning' });
  };

  it('goes back to the settings', async () => {
    const { user } = await setup(seedAC, true);
    const dialog = await openEditor(user);
    await user.click(within(dialog).getByRole('button', { name: 'Tillbaka' }));
    expect(await screen.findByRole('dialog', { name: 'Inställningar' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Butikens ordning' })).toBeNull());
  });

  it('opens for the first store when no store is chosen', async () => {
    const { user } = await setup(seedAC, true);
    const dialog = await openEditor(user);
    expect(within(dialog).getByRole('button', { name: STORES[0].name })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens for the store that is chosen', async () => {
    const { user } = await setup(seedAC, true);
    await chooseStore(user, STORES[1].name);
    const dialog = await openEditor(user);
    expect(within(dialog).getByRole('button', { name: STORES[1].name })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('quick-add toggle', () => {
  it('shows the plus when the bar is hidden and the bar after pressing it', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Stäng' }));
    expect(useUi.getState().showQuickAdd).toBe(false);
    expect(screen.queryByRole('textbox', { name: 'Lägg till vara' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lägg till varor' }));
    expect(useUi.getState().showQuickAdd).toBe(true);
    const field = screen.getByRole('textbox', { name: 'Lägg till vara' });
    expect(field).toBeInTheDocument();
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('button', { name: 'Lägg till varor' })).toBeNull();
  });
});

describe('list controls', () => {
  it('adds a list from the top button', async () => {
    const { store, user } = await setup();
    await user.click(screen.getAllByRole('button', { name: 'Ny lista' })[0]);
    expect(store.getState().sections).toHaveLength(2);
  });

  it('opens the settings sheet on the invite view from the share button', async () => {
    const { user } = await setup(undefined, true);
    await user.click(screen.getByRole('button', { name: 'Dela' }));
    expect(
      await screen.findByText('De ser den här listan när de loggar in med den e-postadressen.'),
    ).toBeInTheDocument();
  });
});

describe('store label', () => {
  it('steps through no store and each store when tapped', async () => {
    const { user } = await setup();
    const grocery = screen.getByRole('region', { name: 'Grocery List' });
    const names = STORES.map((s) => s.name);
    const label = () => within(grocery).getByRole('button', { name: /Tryck för att byta butik/ });
    // The list starts with store sorting on but no store chosen on this device.
    await user.click(label());
    expect(label()).toHaveTextContent(names[0]);
    await user.click(label());
    expect(label()).toHaveTextContent(names[1]);
    await user.click(label());
    expect(label()).toHaveTextContent('Ingen butik vald');
    await user.click(label());
    expect(label()).toHaveTextContent(names[0]);
  });
});

describe('collapsing a list', () => {
  const title = () => screen.getByRole('textbox', { name: 'Listrubrik' });
  const grocery = () => screen.getByRole('region', { name: 'Grocery List' });

  it('folds to just the title when the title is tapped, and unfolds again', async () => {
    const { user } = await setup(seedAC);
    expect(lines()).toEqual(['A', 'C']);
    // Nothing to unfold yet, so no chevron.
    expect(grocery().querySelector('svg.lucide-chevron-right')).toBeNull();
    await user.click(title());
    expect(lines()).toEqual([]);
    expect(grocery().querySelector('svg.lucide-chevron-right')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Ingen butik vald/ })).not.toBeNull();
    await user.click(title());
    expect(lines()).toEqual(['A', 'C']);
    expect(grocery().querySelector('svg.lucide-chevron-right')).toBeNull();
  });

  it('remembers the fold per device', async () => {
    const { sectionId, user } = await setup(seedAC);
    await user.click(title());
    expect(useUi.getState().collapsedSections).toEqual([sectionId]);
    expect(localStorage.getItem('storenotes.collapsedSections')).toBe(JSON.stringify([sectionId]));
  });

  it('does not show a keyboard field for the title until renaming', async () => {
    const { user } = await setup(seedAC);
    expect(title()).toHaveAttribute('readonly');
    await user.click(screen.getByRole('button', { name: 'Alternativ för Grocery List' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Byt namn' }));
    await waitFor(() => expect(document.activeElement).toBe(title()));
    expect(title()).not.toHaveAttribute('readonly');
    await user.keyboard('{Backspace}');
    await user.tab();
    expect(title()).toHaveAttribute('readonly');
    expect(screen.queryAllByRole('textbox', { name: 'Vara' }).length).toBe(2);
  });
});

describe('moving a list', () => {
  it('lists the sections in their saved order', async () => {
    const { store, user } = await setup();
    await user.click(screen.getAllByRole('button', { name: 'Ny lista' }).at(-1)!);
    const [first, second] = [...store.getState().sections].sort(byManual);
    act(() => store.getState().moveSection(second.id, 0));
    const titles = screen
      .getAllByRole('textbox', { name: 'Listrubrik' })
      .map((el) => (el as HTMLTextAreaElement).value);
    expect(titles).toEqual(['', 'Grocery List']);
    expect(first.title).toBe('Grocery List');
  });
});

describe('store per list', () => {
  it('changes the store of one list only', async () => {
    const { user } = await setup((note) => {
      const gifts = note.addSection('Gifts');
      note.setStoreSort(gifts, true);
    });
    const label = (name: string) =>
      within(screen.getByRole('region', { name })).getByRole('button', {
        name: /Tryck för att byta butik/,
      });
    await user.click(label('Grocery List'));
    expect(label('Grocery List')).toHaveTextContent(STORES[0].name);
    expect(label('Gifts')).toHaveTextContent('Ingen butik vald');
    await user.click(label('Gifts'));
    await user.click(label('Gifts'));
    expect(label('Gifts')).toHaveTextContent(STORES[1].name);
    expect(label('Grocery List')).toHaveTextContent(STORES[0].name);
  });
});

describe('store choice stays on this device', () => {
  it('writes nothing to the shared list when a store is chosen', async () => {
    const { store, user } = await setup(seedAC);
    const before = JSON.stringify(store.getState().sections);
    await chooseStore(user, STORES[0].name);
    await user.click(screen.getByRole('button', { name: /Tryck för att byta butik/ }));
    expect(JSON.stringify(store.getState().sections)).toBe(before);
    expect(localStorage.getItem('storenotes.sectionStores')).toContain(STORES[1].id);
  });

  it('sorts by store from the choice alone, for a list that was never flagged', async () => {
    const { store, user } = await setup(seedAC);
    store.getState().setStoreSort(store.getState().sections[0].id, false);
    await chooseStore(user, STORES[0].name);
    expect(screen.getByRole('button', { name: /Tryck för att byta butik/ })).toHaveTextContent(
      STORES[0].name,
    );
  });
});

describe('items someone else added', () => {
  const row = (text: string) =>
    fields().find((el) => el.value === text)!.closest('[data-draggable]') as HTMLElement;
  const idOf = (store: Awaited<ReturnType<typeof setup>>['store'], text: string) =>
    store.getState().items.find((i) => i.text === text)!.id;
  // jsdom has no AnimationEvent, so there React listens for the prefixed event.
  const endAnimation = (el: Element) =>
    fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks the line until its highlight has faded, and leaves the others alone', async () => {
    const { store } = await setup(seedAC);
    act(() => useUi.getState().markFresh([idOf(store, 'C')]));
    expect(row('C')).toHaveAttribute('data-fresh', 'seen');
    expect(row('A')).not.toHaveAttribute('data-fresh');

    endAnimation(row('C'));
    expect(row('C')).not.toHaveAttribute('data-fresh');
    expect(useUi.getState().freshIds).toEqual([]);
  });

  it('highlights a line that arrived empty once its text arrives', async () => {
    // The other device sends the empty line first and the text when the field is left.
    const { store } = await setup(seedAC);
    let id = '';
    act(() => {
      id = store.getState().addItem(store.getState().sections[0].id, '');
      useUi.getState().markFresh([id]);
    });
    expect(lines()).toEqual(['A', 'C']);

    act(() => store.getState().setItemText(id, 'B'));
    expect(row('B')).toHaveAttribute('data-fresh', 'seen');
  });

  it('keeps the highlight when an animation inside the line ends', async () => {
    const { store } = await setup(seedAC);
    act(() => useUi.getState().markFresh([idOf(store, 'C')]));
    endAnimation(fields()[1]);
    expect(row('C')).toHaveAttribute('data-fresh', 'seen');
  });

  it('starts fading only once the line is on screen', async () => {
    const watching = new Map<Element, (entries: { isIntersecting: boolean }[]) => void>();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private report: (entries: { isIntersecting: boolean }[]) => void) {}
        observe(el: Element) {
          watching.set(el, this.report);
        }
        disconnect() {}
      },
    );
    const { store } = await setup(seedAC);
    act(() => useUi.getState().markFresh([idOf(store, 'C')]));
    expect(row('C')).toHaveAttribute('data-fresh', 'new');

    act(() => watching.get(row('C'))!([{ isIntersecting: true }]));
    expect(row('C')).toHaveAttribute('data-fresh', 'seen');
  });

  it('waits for the app to be in front before it starts fading', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { store } = await setup(seedAC);
    act(() => useUi.getState().markFresh([idOf(store, 'C')]));
    expect(row('C')).toHaveAttribute('data-fresh', 'new');

    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(row('C')).toHaveAttribute('data-fresh', 'seen');
    visibility.mockRestore();
  });
});
