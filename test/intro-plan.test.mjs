import test from 'node:test';
import assert from 'node:assert/strict';
import { introPlan } from '../server/intro-plan.js';
import { templates } from '../server/templates.js';

for (const lang of ['de', 'en']) {
  const tpls = templates(lang);
  test(`Einführung (${lang}): Vorschlag für Einzel- und Gruppenchats aus der Auswahl`, () => {
    // nur Leitung
    let p = introPlan([], tpls, lang);
    assert.deepEqual(p.bots.map((b) => b.id), ['leitung']);
    assert.equal(p.groups.length, 0);
    // ein Bereich: Einzelchat, keine Gruppe
    p = introPlan(['planning'], tpls, lang);
    assert.deepEqual(p.bots.map((b) => b.id), ['leitung', 'planer']);
    assert.equal(p.groups.length, 0);
    // Recherche + Schreiben: fertiges Kampagnen-Team
    p = introPlan(['research', 'writing'], tpls, lang);
    assert.equal(p.groups.length, 1);
    assert.equal(p.groups[0].id, 'kampagne');
    assert.deepEqual(p.groups[0].botIds, ['leitung', 'recherche', 'texter', 'faktencheck']);
    assert.ok(p.groups[0].members.every(Boolean));
    // Programmieren + Planen: Bau-Team, dessen Mitglied Faktencheck bekommt auch einen Einzelchat
    p = introPlan(['coding', 'planning'], tpls, lang);
    assert.equal(p.groups[0].id, 'bauen');
    assert.ok(p.bots.some((b) => b.id === 'faktencheck'));
    // andere Kombination: eigene Gruppe aus Leitung und Auswahl
    p = introPlan(['learning', 'review'], tpls, lang);
    assert.equal(p.groups[0].id, 'custom');
    assert.deepEqual(p.groups[0].botIds, ['leitung', 'lernen', 'rueckblick']);
    // Unbekanntes wird ignoriert, keine Doppelten
    p = introPlan(['coding', 'coding', 'quatsch'], tpls, lang);
    assert.deepEqual(p.bots.map((b) => b.id), ['leitung', 'coder']);
  });
}
