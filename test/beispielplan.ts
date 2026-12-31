// Erfundene Wohnung für Tests, Aufbau wie die Datei, die der Reiter „Grundriss“ annimmt
export const BEISPIELPLAN = {
    version: 1,
    einheit: 'm',
    breite: 10,
    hoehe: 6,
    hinweis: 'Felder, die niemand braucht, fallen weg',
    raeume: [
        {
            id: 'flur',
            name: 'Flur',
            umriss: [
                [0.2, 2.6],
                [9.8, 2.6],
                [9.8, 3.8],
                [0.2, 3.8],
            ],
            beschriftung: [5, 3.2],
        },
        {
            id: 'buero',
            name: 'Büro',
            umriss: [
                [0.2, 0.2],
                [4.9, 0.2],
                [4.9, 2.5],
                [0.2, 2.5],
            ],
            beschriftung: [2.5, 1.35],
        },
        {
            id: 'bad',
            name: 'Bad',
            umriss: [
                [5, 0.2],
                [9.8, 0.2],
                [9.8, 2.5],
                [5, 2.5],
            ],
            beschriftung: [7.4, 1.35],
        },
        {
            id: 'wohnzimmer',
            name: 'Wohnzimmer',
            umriss: [
                [0.2, 3.9],
                [9.8, 3.9],
                [9.8, 5.8],
                [0.2, 5.8],
            ],
            beschriftung: [5, 4.85],
        },
    ],
    waende: {
        aussenkante: [
            [0, 0],
            [10, 0],
            [10, 6],
            [0, 6],
        ],
        flaechen: [
            { x: 0, y: 0, breite: 10, hoehe: 0.2 },
            { x: 0, y: 5.8, breite: 10, hoehe: 0.2 },
            { x: 0, y: 0.2, breite: 0.2, hoehe: 5.6 },
            { x: 9.8, y: 0.2, breite: 0.2, hoehe: 5.6 },
            { x: 0.2, y: 2.5, breite: 9.6, hoehe: 0.1 },
            { x: 0.2, y: 3.8, breite: 9.6, hoehe: 0.1 },
            { x: 4.9, y: 0.2, breite: 0.1, hoehe: 2.3 },
        ],
    },
    tueren: [
        {
            id: 'eingang',
            verbindet: ['aussen', 'flur'],
            oeffnung: { x: 9.8, y: 2.7, breite: 0.2, hoehe: 1 },
            scharnier: [9.8, 2.7],
            blatt_offen: [8.8, 2.7],
            blatt_zu: [9.8, 3.7],
        },
        { id: 'buero', verbindet: ['flur', 'buero'], oeffnung: { x: 2, y: 2.5, breite: 0.9, hoehe: 0.1 } },
        { id: 'bad', verbindet: ['flur', 'bad'], oeffnung: { x: 7, y: 2.5, breite: 0.9, hoehe: 0.1 } },
        { id: 'wohnzimmer', verbindet: ['flur', 'wohnzimmer'], oeffnung: { x: 4, y: 3.8, breite: 0.9, hoehe: 0.1 } },
    ],
    fenster: [
        { id: 'buero', raum: 'buero', oeffnung: { x: 1.5, y: 0, breite: 1.4, hoehe: 0.2 } },
        { id: 'wohnzimmer', raum: 'wohnzimmer', oeffnung: { x: 3, y: 5.8, breite: 2.004, hoehe: 0.2 } },
    ],
};
