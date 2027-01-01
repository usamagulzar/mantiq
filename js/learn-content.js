/**
 * learn-content.js
 * Everything Mantiq teaches with words: the note behind each "?" button, the
 * lessons, and the Pro Tips. tutorial.js turns it into windows.
 *
 * A lesson section has a heading and any of: body, steps (numbered), table
 * ({ head, rows }), code, list, after. Texts are HTML.
 * `tries` are expressions the reader can open; `view` is the id after "btn-view-".
 */

// Order of the lessons in the Learn window, in groups
const LEARN_GROUPS = [
  { title: 'Start here', keys: ['basics', 'truth_table', 'sop_pos'] },
  { title: 'Simplify', keys: ['algebraic_proof', 'kmap', 'quine_mccluskey'] },
  { title: 'See the circuit', keys: ['circuit_diagram', 'simulation', 'waveform'] },
  { title: 'Build it', keys: ['breadboard', 'verilog_gate', 'verilog_dataflow'] }
];

const CONCEPT_NOTES = {
  simulation: {
    title: 'A circuit you can switch',
    body: `Click an input to flip it between 0 and 1. Lit wires carry a 1. The original and the simplified circuit share the same inputs, so one click changes both.`,
    tip: `Go through the input combinations one by one. If the simplification is right, both outputs agree every time.`
  },
  circuit_diagram: {
    title: 'Your expression as gates',
    body: `Inputs enter on the left and the result leaves on the right. The original circuit is drawn from what you typed, the simplified one from the minimal answer.`,
    tip: `The gear button redraws the circuit with only NAND or only NOR gates, or with fewer inputs per gate.`
  },
  breadboard: {
    title: 'Build it for real',
    body: `Mantiq looks for the fewest 74-series chips that make your function, puts them on a breadboard and routes every wire. "Fewest possible" means the search proved that no smaller set of its chips works. "Best found" means it ran out of time before proving that. Open <b>My chips</b> to enter what is in your kit, and Mantiq builds the circuit from those chips only.`,
    tip: `Click an equation to light up its gate and wires on the board. Flip the switches to test the circuit before you build it.`
  },
  verilog_gate: {
    title: 'Gate level Verilog',
    body: `One line per gate, joined by named wires. It is the circuit diagram written as text.`,
    tip: `In <code>and g1(w1, a, b);</code> the output comes first, then the inputs.`
  },
  verilog_dataflow: {
    title: 'Dataflow Verilog',
    body: `The whole function in one <code>assign</code> line, using <code>&amp;</code> for AND, <code>|</code> for OR and <code>~</code> for NOT. It describes the same function as the gate level code.`,
    tip: `Use the switch below the code to include or leave out a testbench.`
  },
  kmap: {
    title: 'A truth table you can simplify by eye',
    body: `Each cell is one row of the truth table. Neighbouring cells differ in one variable, so a block of 1s becomes one short term. Click a cell to change it from 0 to 1 to X (don't care) and back.`,
    tip: `Take the biggest blocks you can. Doubling a block removes one more variable from its term.`
  },
  kmap_wrap: {
    title: 'The edges touch',
    body: `The left and right edges are neighbours, and so are the top and bottom. Drag the map to slide a split group back together.`,
    tip: `In a 4-variable map the four corners form one group of 4.`
  },
  kmap_3d: {
    title: 'Five and six variables in 3D',
    body: `The flat maps are stacked as layers, and each cell is a cube. Cells in the same place on neighbouring layers are neighbours too. Drag to rotate and scroll to zoom.`,
    tip: `Use Explode to pull the layers apart when a group is hidden inside.`
  },
  truth_table: {
    title: 'Every input, every output',
    body: `One row for each combination of inputs, with the output your expression gives. Two expressions are equal exactly when their truth tables are the same.`,
    tip: `Export CSV saves the table, so you can compare it with one you made by hand.`
  },
  waveform: {
    title: 'The truth table over time',
    body: `The inputs step through every combination from left to right. A high line is 1 and a low line is 0.`,
    tip: `Pick any moment and read straight down. That column is one row of the truth table.`
  },
  algebraic_proof: {
    title: 'The simplification, one law at a time',
    body: `Each line follows from the one above by the law named beside it. Tap a line to see how that law works.`,
    tip: `Open Laws to choose which laws the proof may use, for example only the ones your course has covered.`
  },
  quine_mccluskey: {
    title: 'K-map grouping, done with a table',
    body: `Rows that differ in one bit are merged again and again until nothing more merges. What is left are the prime implicants. A chart then picks the fewest that cover every 1.`,
    tip: `A dash means that variable has dropped out of the term.`
  }
};

const PRO_TIPS = [
  {
    category: 'Type less',
    tips: [
      `Leave out the AND sign: <code>AB'C</code> means A AND NOT B AND C.`,
      `Paste expressions from notes or books. Symbols such as <code>∧ ∨ ¬ ⊕ → ↔</code> work as they are.`,
      `Name your own variables in front of a row list, like <code>x,y,z: m(1,2)</code>.`,
      `Numbered variables work too: type <code>A1B0 + A1'</code> and the digits become subscripts.`
    ]
  },
  {
    category: 'Fill in a K-map',
    tips: [
      `Type <code>KMAP(4)</code> for an empty map, then click its cells. Each click goes from 0 to 1 to X and back.`,
      `The expression bar follows your clicks as a minterm list, so you can share or edit the map as text.`,
      `Slide a map with the <b>WRP</b> button (2 to 4 variables), or open it in <b>3D</b> (5 and 6).`
    ]
  },
  {
    category: 'Get the proof you need',
    tips: [
      `Tap a proof step, then <b>Solve without this law</b> to get around a law you may not use.`,
      `When several proofs are found, switch between them above the steps. The number is how many steps each takes.`,
      `If your chosen laws are not enough, Mantiq names one that would help.`
    ]
  },
  {
    category: 'Compare answers',
    tips: [
      `Several cards next to the result mean several answers are equally short. Click one to use it in the diagram, map and code.`,
      `Switch between <b>SOP</b> and <b>POS</b>. Whichever has fewer letters usually needs less wiring.`
    ]
  },
  {
    category: 'Turn it into hardware',
    tips: [
      `The gear on a circuit rebuilds it with <b>NAND only</b> or <b>NOR only</b>, and sets the most inputs a gate may have.`,
      `Check <b>Breadboard</b> before you buy parts. It often needs fewer chips than the diagram suggests.`,
      `Flip the switches on the breadboard to test it before you place a wire.`
    ]
  },
  {
    category: 'Take it with you',
    tips: [
      `The share button in the expression bar makes a link that opens your exact expression.`,
      `Save the truth table as CSV, pictures of the waveform, map, circuit and breadboard as PNG, and the Verilog as a file.`
    ]
  }
];

const LEARN_CONTENT = {
  basics: {
    title: 'Boolean algebra from zero',
    tagline: 'Two values, three operations, and how to read an expression.',
    sections: [
      {
        heading: 'Only two values',
        body: `A Boolean variable is either <b>0</b> or <b>1</b>. Think of a switch that is off or on, a statement that is false or true, or a wire at 0 V or 5 V. Everything a digital circuit does is built from these two values.`
      },
      {
        heading: 'Three operations',
        table: {
          head: ['Operation', 'Written', 'The result is 1 when'],
          rows: [
            ['AND', '<code>AB</code>', 'A and B are both 1'],
            ['OR', '<code>A + B</code>', 'at least one of them is 1'],
            ['NOT', `<code>A'</code>`, 'A is 0']
          ]
        },
        after: `The plus sign is not ordinary addition. In Boolean algebra <code>1 + 1 = 1</code>, because "at least one is 1" is still true when both are.`
      },
      {
        heading: 'Four more, made from those three',
        table: {
          head: ['Operation', 'Written', 'The result is 1 when'],
          rows: [
            ['NAND', `<code>(AB)'</code>`, 'not both are 1'],
            ['NOR', `<code>(A + B)'</code>`, 'both are 0'],
            ['XOR', `<code>A ^ B</code>`, 'they are different'],
            ['XNOR', `<code>A = B</code>`, 'they are the same']
          ]
        }
      },
      {
        heading: 'What goes first',
        body: `NOT is done first, then AND, then XOR, then OR. Brackets go before all of them.`,
        list: [
          `<code>A + BC</code> means <code>A + (BC)</code>, not <code>(A + B)C</code>.`,
          `<code>AB'</code> negates only B. <code>(AB)'</code> negates the whole product.`,
          `<code>A + B^C</code> means <code>A + (B^C)</code>.`
        ]
      },
      {
        heading: 'Worked example',
        body: `Find <code>AB' + C</code> when A = 1, B = 0 and C = 0.`,
        steps: [
          `NOT first: <code>B' = 1</code>.`,
          `Then AND: <code>AB' = 1 · 1 = 1</code>.`,
          `Then OR: <code>1 + 0 = 1</code>.`
        ],
        after: `So the output is 1. Do this for every combination of inputs and you have a truth table, which is the next lesson.`
      }
    ],
    tries: [
      { expr: `AB' + C`, view: 'sim' },
      { expr: `A ^ B`, view: 'table' },
      { expr: `(AB)'`, view: 'circuit' }
    ]
  },

  truth_table: {
    title: 'Truth tables',
    tagline: 'The full description of a function, one row per input combination.',
    sections: [
      {
        heading: 'The idea',
        body: `A truth table lists every combination of inputs and the output for each. Each new input doubles the table, so <b>n</b> inputs give <b>2ⁿ</b> rows: 4 rows for two inputs, 8 for three, 64 for six.`
      },
      {
        heading: 'Fill one in by hand',
        steps: [
          `Write the input rows by counting in binary: 000, 001, 010 and so on. You cannot miss a row this way.`,
          `Add a column for each part of the expression.`,
          `Work out the parts first, then the output.`
        ]
      },
      {
        heading: 'Worked example: AB + C',
        table: {
          head: ['Row', 'A', 'B', 'C', 'AB', 'AB + C'],
          rows: [
            ['0', '0', '0', '0', '0', '0'],
            ['1', '0', '0', '1', '0', '<b>1</b>'],
            ['2', '0', '1', '0', '0', '0'],
            ['3', '0', '1', '1', '0', '<b>1</b>'],
            ['4', '1', '0', '0', '0', '0'],
            ['5', '1', '0', '1', '0', '<b>1</b>'],
            ['6', '1', '1', '0', '1', '<b>1</b>'],
            ['7', '1', '1', '1', '1', '<b>1</b>']
          ]
        }
      },
      {
        heading: 'Row numbers are a shorthand',
        body: `Read the inputs of a row as a binary number and you get its row number: 110 is row 6. The rows with output 1 are the <b>minterms</b>, so the table above is just <code>m(1,3,5,6,7)</code>. The rows with output 0 are the <b>maxterms</b>, so it is also <code>M(0,2,4)</code>. You can type either one into Mantiq.`
      },
      {
        heading: 'Don\'t cares',
        body: `Sometimes an input combination never happens, or its output does not matter. Mark that row <b>X</b>, a don't care, and it may count as 0 or 1, whichever gives the simpler circuit. In Mantiq, add <code>d(...)</code> after the row list.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Variable order. Row 6 is A = 1, B = 1, C = 0 only when A is the first column.`,
          `Checking only a few rows. Two expressions are equal only when <b>every</b> row matches.`
        ]
      }
    ],
    tries: [
      { expr: 'AB + C', view: 'table' },
      { expr: 'm(1,3,5,6,7)', view: 'table' },
      { expr: 'm(1,3) d(5,7)', view: 'kmap' }
    ]
  },

  sop_pos: {
    title: 'SOP and POS',
    tagline: 'The two standard shapes of an expression, and how to get both from a table.',
    sections: [
      {
        heading: 'Two shapes, one function',
        body: `A <b>sum of products</b> (SOP) is ANDs joined by OR, like <code>AB + C</code>. A <b>product of sums</b> (POS) is ORs joined by AND, like <code>(A + C)(B + C)</code>. Those two are the same function. SOP says when the output is 1. POS says when it is not 0.`
      },
      {
        heading: 'SOP: read the 1s',
        steps: [
          `Take each row where the output is 1.`,
          `Write all variables as an AND. Keep a variable that is 1, and negate one that is 0. Row 011 gives <code>A'BC</code>.`,
          `Join these terms with OR.`
        ]
      },
      {
        heading: 'POS: read the 0s',
        steps: [
          `Take each row where the output is 0.`,
          `Write all variables as an OR, the other way round: keep a variable that is <b>0</b>, and negate one that is <b>1</b>. Row 010 gives <code>(A + B' + C)</code>.`,
          `Join these brackets with AND.`
        ],
        after: `The flip makes sense: <code>(A + B' + C)</code> is 0 for row 010 and for no other row.`
      },
      {
        heading: 'Worked example: AB + C',
        body: `The output is 1 in rows 1, 3, 5, 6, 7 and 0 in rows 0, 2, 4. Written out in full, the <b>canonical</b> forms are:`,
        code: `SOP  A'B'C + A'BC + AB'C + ABC' + ABC\nPOS  (A + B + C)(A + B' + C)(A' + B + C)`,
        after: `Simplified, the <b>minimal</b> forms are <code>AB + C</code> and <code>(A + C)(B + C)</code>.`
      },
      {
        heading: 'Which one is shorter?',
        body: `In canonical form, count the rows: fewer 1s makes SOP shorter, fewer 0s makes POS shorter. After simplifying, that rule no longer holds. The example has fewer 0s, yet the minimal SOP has 3 letters and the minimal POS has 4. Work out both and compare, or press the SOP button in Mantiq.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Using the SOP rule for POS. In POS a 1 is the one you negate.`,
          `Mixing up <b>canonical</b> and <b>minimal</b>. Canonical terms contain every variable. Minimal ones contain as few as possible.`
        ]
      }
    ],
    tries: [
      { expr: 'AB + C', view: 'table' },
      { expr: 'M(0,2,4)', view: 'kmap' }
    ]
  },

  algebraic_proof: {
    title: 'Simplifying with algebra',
    tagline: 'The laws, what to look for, and three full examples.',
    sections: [
      {
        heading: 'The laws',
        body: `Every law comes as a pair. Swap AND with OR and 0 with 1, and you get its other half.`,
        table: {
          head: ['Law', 'OR form', 'AND form'],
          rows: [
            ['Identity', '<code>A + 0 = A</code>', '<code>A · 1 = A</code>'],
            ['Annihilation', '<code>A + 1 = 1</code>', '<code>A · 0 = 0</code>'],
            ['Idempotent', '<code>A + A = A</code>', '<code>A · A = A</code>'],
            ['Complement', `<code>A + A' = 1</code>`, `<code>A · A' = 0</code>`],
            ['Distributive', '<code>A + BC = (A + B)(A + C)</code>', '<code>A(B + C) = AB + AC</code>'],
            ['Absorption', '<code>A + AB = A</code>', '<code>A(A + B) = A</code>'],
            ['Combining', `<code>AB + AB' = A</code>`, `<code>(A + B)(A + B') = A</code>`],
            ['Redundant literal', `<code>A + A'B = A + B</code>`, `<code>A(A' + B) = AB</code>`],
            ['De Morgan', `<code>(A + B)' = A'B'</code>`, `<code>(AB)' = A' + B'</code>`],
            ['Consensus', `<code>AB + A'C + BC = AB + A'C</code>`, `<code>(A+B)(A'+C)(B+C) = (A+B)(A'+C)</code>`]
          ]
        },
        after: `There is also double negation: <code>A'' = A</code>.`
      },
      {
        heading: 'What to look for, in order',
        steps: [
          `<b>A bar over brackets.</b> Use De Morgan until every NOT sits on a single variable.`,
          `<b>A term inside another term.</b> <code>AB</code> contains <code>A</code>, so absorption removes it.`,
          `<b>Two terms that differ in one bar.</b> <code>ABC + ABC'</code> combines into <code>AB</code>.`,
          `<b>A variable alone, and its opposite in another term.</b> <code>A + A'B</code> becomes <code>A + B</code>.`,
          `<b>Stuck?</b> Look for a consensus term, or multiply a term by <code>(B + B')</code> to split it.`
        ]
      },
      {
        heading: 'Example 1: combine, then trim',
        code: `AB + AB' + A'C\n= A + A'C        Combining\n= A + C          Redundant literal`
      },
      {
        heading: 'Example 2: use a term twice',
        body: `Because <code>A + A = A</code>, you may copy a term. Here <code>ABC</code> is used three times:`,
        code: `ABC + A'BC + AB'C + ABC'\n= (ABC + A'BC) + (ABC + AB'C) + (ABC + ABC')   Idempotent\n= BC + AC + AB                                 Combining, three times`
      },
      {
        heading: 'Example 3: why consensus works',
        body: `<code>BC</code> looks useful in <code>AB + A'C + BC</code>, but split it and both halves disappear:`,
        code: `AB + A'C + BC\n= AB + A'C + BC(A + A')       Complement\n= AB + A'C + ABC + A'BC       Distributive\n= AB + A'C                    Absorption, twice`
      },
      {
        heading: 'Practise with the proof view',
        list: [
          `Solve it on paper first, then open <b>Proofs</b> and compare line by line. A different order is fine when every step names a real law.`,
          `Open <b>Laws</b> and turn off the ones you have not covered yet. Mantiq finds another way, or tells you which law is missing.`,
          `One law alone is often not enough. That is a useful result too: it shows what the law cannot do.`
        ]
      },
      {
        heading: 'Watch out for',
        list: [
          `Forgetting to swap the operator in De Morgan. <code>(AB)'</code> is <code>A' + B'</code>, not <code>A'B'</code>.`,
          `Cancelling as in ordinary algebra. From <code>A + B = A + C</code> you cannot conclude that <code>B = C</code>.`,
          `Stopping too early. Compare the number of terms with a K-map to be sure.`
        ]
      }
    ],
    tries: [
      { expr: `AB + AB' + A'C`, view: 'solution' },
      { expr: `ABC + A'BC + AB'C + ABC'`, view: 'solution' },
      { expr: `AB + A'C + BC`, view: 'solution' }
    ]
  },

  kmap: {
    title: 'Karnaugh maps',
    tagline: 'Simplify by grouping 1s, from two variables up to six.',
    sections: [
      {
        heading: 'Why it works',
        body: `A K-map is a truth table folded into a grid. The rows and columns are labelled <b>00, 01, 11, 10</b>, so that each step changes only one bit. That makes every pair of neighbours differ in one variable, and <code>AB + AB' = A</code> removes it. Grouping cells is that law, done by eye.`
      },
      {
        heading: 'The method',
        steps: [
          `Fill in the 1s, and an X for each don't care.`,
          `Circle blocks of 1s. A block is a rectangle of 1, 2, 4, 8 or 16 cells.`,
          `Make each block as big as it can be. Blocks may overlap and may wrap around the edges.`,
          `Start with any 1 that fits in only one of these biggest blocks. That block is <b>essential</b>.`,
          `Cover the 1s that are left with as few blocks as possible.`,
          `Write one term per block: keep the variables that do not change inside it. A variable that stays 1 is written plain, one that stays 0 gets a bar.`
        ]
      },
      {
        heading: 'Worked example: corners and centre',
        body: `Take <code>A,B,C,D: m(0,2,5,7,8,10,13,15)</code>:`,
        code: `        CD\nAB    00  01  11  10\n00     1   0   0   1\n01     0   1   1   0\n11     0   1   1   0\n10     1   0   0   1`,
        list: [
          `The four cells in the centre have B = 1 and D = 1, while A and C change. That block is <code>BD</code>.`,
          `The four corners have B = 0 and D = 0. The edges touch, so they are one block: <code>B'D'</code>.`
        ],
        after: `The answer is <code>BD + B'D'</code>. Eight terms of four letters became two terms of two.`
      },
      {
        heading: 'Use don\'t cares only when they help',
        body: `In <code>m(1,3) d(5,7)</code> the two 1s alone give <code>A'C</code>. Let the two X cells join, and the block of four gives just <code>C</code>. An X that does not make a block bigger is left out, and it never needs covering.`
      },
      {
        heading: 'Reading POS from the map',
        body: `Group the <b>0s</b> in the same way. In each block, a variable that stays 0 is written plain and one that stays 1 gets a bar, and they are joined with OR. AND the brackets together.`
      },
      {
        heading: 'More than one right answer',
        body: `In <code>m(0,1,2,5,6,7)</code> every 1 fits in two different pairs, so no block is essential. Three pairs are enough, and you can choose them in two ways: <code>AB + A'C' + B'C</code> or <code>AC + A'B' + BC'</code>. Both are minimal. Mantiq shows every such answer as a card.`
      },
      {
        heading: 'Five and six variables',
        body: `Draw two or four 4-variable maps. Cells in the same position on neighbouring maps are neighbours too, so a block can run through several maps. In Mantiq, press <b>3D</b> to see the maps stacked, with such a block as one solid shape. With 2 to 4 variables that button is <b>WRP</b>, which lets you slide the map across its own edges.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Labelling the columns 00, 01, 10, 11. Then neighbours differ in two bits and the groups are wrong.`,
          `Diagonal groups, or groups of 3 or 6. Neither gives a single term.`,
          `Missing a group that wraps around, above all the four corners.`,
          `Adding a block whose 1s are all covered already. It is correct but not minimal.`
        ]
      }
    ],
    tries: [
      { expr: 'A,B,C,D: m(0,2,5,7,8,10,13,15)', view: 'kmap' },
      { expr: 'm(1,3) d(5,7)', view: 'kmap' },
      { expr: 'm(0,1,2,5,6,7)', view: 'kmap' },
      { expr: 'KMAP(4)', view: 'kmap', label: 'Fill in an empty map' }
    ]
  },

  quine_mccluskey: {
    title: 'The Quine-McCluskey method',
    tagline: 'The K-map idea as a procedure a computer can follow.',
    sections: [
      {
        heading: 'Why use it',
        body: `A K-map depends on you spotting the groups. Quine-McCluskey finds every group by comparing bits, so nothing is missed. It is more writing, but each step is mechanical, which is why it suits exams and programs.`
      },
      {
        heading: 'The method',
        steps: [
          `Write each minterm in binary, and don't cares too. Sort them by how many 1s they have.`,
          `Compare each term with the ones that have one more 1. If they differ in <b>one</b> bit, merge them and put a dash there. Tick both.`,
          `Repeat with the merged terms. Dashes must be in the same places. Stop when nothing merges.`,
          `Every term without a tick is a <b>prime implicant</b>.`,
          `Make a chart: prime implicants against minterms. Leave don't cares out of it.`,
          `A minterm covered by only one prime implicant makes that one <b>essential</b>. Take all of those, then the fewest others that cover the rest.`
        ]
      },
      {
        heading: 'Worked example: m(1,3,5,6,7)',
        body: `Sorted by number of 1s: <code>001</code>, then <code>011 101 110</code>, then <code>111</code>.`,
        table: {
          head: ['First merge', 'Second merge'],
          rows: [
            ['1, 3 → <code>0-1</code>', '1, 3, 5, 7 → <code>--1</code>'],
            ['1, 5 → <code>-01</code>', '(the same again)'],
            ['3, 7 → <code>-11</code>', ''],
            ['5, 7 → <code>1-1</code>', ''],
            ['6, 7 → <code>11-</code>', 'merges with nothing']
          ]
        },
        after: `Two terms have no tick: <code>--1</code>, which is C, and <code>11-</code>, which is AB.`
      },
      {
        heading: 'The chart',
        table: {
          head: ['', '1', '3', '5', '6', '7'],
          rows: [
            ['<code>--1</code> (C)', '✓', '✓', '✓', '', '✓'],
            ['<code>11-</code> (AB)', '', '', '', '✓', '✓']
          ]
        },
        after: `Only C covers row 1, and only AB covers row 6, so both are essential. Together they cover everything: <code>AB + C</code>.`
      },
      {
        heading: 'Reading a term back',
        body: `Go through the bits in variable order: 1 is the variable, 0 is its complement, and a dash is left out. <code>1-0</code> over A, B, C is <code>AC'</code>.`
      },
      {
        heading: 'Its limit',
        body: `The method always finds a minimal answer, but the number of prime implicants can grow very fast with more variables. Large designs use faster methods that settle for a very good answer, such as Espresso. Mantiq solves up to 6 variables exactly.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Merging terms whose dashes are in different places. <code>0-1</code> and <code>-11</code> do not merge.`,
          `Forgetting that one term may merge several times. Tick it, but keep comparing it.`,
          `Putting don't cares in the chart. They help terms merge, but never need covering.`
        ]
      }
    ],
    tries: [
      { expr: 'm(1,3,5,6,7)', view: 'solution' },
      { expr: 'A,B,C,D: m(0,1,3) d(2,4)', view: 'solution' }
    ]
  },

  circuit_diagram: {
    title: 'Reading circuit diagrams',
    tagline: 'Gate symbols, tracing a circuit, and building with one kind of gate.',
    sections: [
      {
        heading: 'The symbols',
        table: {
          head: ['Gate', 'Looks like'],
          rows: [
            ['AND', 'Flat back, round front'],
            ['OR', 'Curved back, pointed front'],
            ['NOT', 'Triangle with a small circle at its tip'],
            ['NAND, NOR', 'AND or OR with a circle on the output'],
            ['XOR', 'OR with a second curved line at the back'],
            ['XNOR', 'XOR with a circle on the output']
          ]
        },
        after: `The small circle, or <b>bubble</b>, always means NOT.`
      },
      {
        heading: 'From diagram to expression',
        steps: [
          `Start at the inputs on the left.`,
          `Write the result of each gate on its output wire.`,
          `Carry on until you reach the output. What you wrote there is the expression.`
        ],
        after: `The other way round works too: the operation you would do <b>last</b> in the expression is the gate next to the output.`
      },
      {
        heading: 'What simplifying saves',
        body: `<code>ABC + A'BC + AB'C + ABC'</code> needs three NOT gates, four 3-input ANDs and a 4-input OR. Its minimal form <code>AB + AC + BC</code> needs three 2-input ANDs and a 3-input OR. Fewer gates and fewer inputs mean less wiring, less power and less to go wrong. Fewer gates in a row also means a faster circuit.`
      },
      {
        heading: 'Everything from NAND',
        body: `NAND is <b>universal</b>, which means it can make every other gate. So is NOR.`,
        list: [
          `NOT: join both inputs. <code>(AA)' = A'</code>`,
          `AND: a NAND followed by a NOT.`,
          `OR: negate both inputs, then NAND. <code>(A'B')' = A + B</code>`
        ],
        after: `An SOP circuit turns into NANDs without extra layers: replace the ANDs and the OR by NANDs, and the bubbles cancel. For example <code>AB + CD = ((AB)'(CD)')'</code>. A POS circuit does the same with NORs. Press the gear on a circuit in Mantiq and choose <b>NAND only</b> or <b>NOR only</b> to see it.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Missing a bubble. It turns AND into NAND.`,
          `Crossing wires. They are joined only where there is a dot.`
        ]
      }
    ],
    tries: [
      { expr: `ABC + A'BC + AB'C + ABC'`, view: 'circuit' },
      { expr: 'AB + CD', view: 'circuit' }
    ]
  },

  simulation: {
    title: 'Testing a circuit',
    tagline: 'Flip the inputs, follow the signal, find the mistake.',
    sections: [
      {
        heading: 'What you see',
        body: `Mantiq draws the original and the simplified circuit as boards with switches and an output light. A lit wire carries a 1. Both boards share the same switches, so you always compare them on equal terms.`
      },
      {
        heading: 'Test it properly',
        steps: [
          `Start with every input at 0 and note the output.`,
          `Count up in binary: 001, 010, 011 and so on. That covers every case.`,
          `Compare the two output lights each time. One difference is enough to show that a simplification is wrong.`
        ]
      },
      {
        heading: 'Find a mistake',
        body: `When a circuit you drew yourself gives the wrong output, work <b>backwards</b>. Look at the last gate. If its inputs are right and its output is wrong, that gate is the problem. If one of its inputs is wrong, follow that wire back and ask the same question. You reach the mistake without checking every gate.`
      },
      {
        heading: 'What it leaves out',
        body: `Here signals arrive at once. In a real gate the output follows a few nanoseconds later, and signals that take different paths can cause a short false pulse, called a <b>glitch</b> or <b>hazard</b>. The K-map shows where this can happen in an SOP circuit: at neighbouring 1s that share no block. Adding the consensus term as an extra block removes that glitch, which is one good reason to keep a term that is not minimal.`
      }
    ],
    tries: [
      { expr: `AB + A'C + BC`, view: 'sim' },
      { expr: 'A ^ B ^ C', view: 'sim' }
    ]
  },

  waveform: {
    title: 'Reading waveforms',
    tagline: 'The same information as a truth table, drawn over time.',
    sections: [
      {
        heading: 'How to read one',
        body: `Each signal has its own line: high is 1, low is 0, and time runs from left to right. Draw an upright line anywhere and read every signal where it crosses. Those values are one row of the truth table.`
      },
      {
        heading: 'Why the inputs look like a staircase',
        body: `The inputs count up in binary, so the last variable changes at every step, the one before it at every second step, and the next at every fourth. This pattern is the quickest way to test every case, and it is what the testbench in Mantiq's Verilog does too.`
      },
      {
        heading: 'From waveform back to expression',
        steps: [
          `Mark the stretches where the output is high.`,
          `Read the inputs in each stretch as a binary number.`,
          `Those numbers are the minterms. Type them as <code>m(...)</code>.`
        ],
        after: `For example, a 3-input output that is high only at steps 3, 5, 6 and 7 is <code>m(3,5,6,7)</code>, which simplifies to <code>AB + AC + BC</code>.`
      },
      {
        heading: 'On real equipment',
        body: `A logic analyser and a Verilog simulator show this same picture. There, the output moves slightly after the inputs. That gap is the <b>propagation delay</b> of the gates. Mantiq draws ideal signals without delay.`
      }
    ],
    tries: [
      { expr: 'm(3,5,6,7)', view: 'table' },
      { expr: 'A ^ B', view: 'table' }
    ]
  },

  breadboard: {
    title: 'Building on a breadboard',
    tagline: 'From an expression to chips and wires that work.',
    sections: [
      {
        heading: 'How a breadboard is connected',
        list: [
          `Each column has two groups of five holes, <b>a to e</b> and <b>f to j</b>. The holes in a group are joined.`,
          `The gap in the middle separates the two groups. A chip sits across it, so each pin gets its own group.`,
          `The long rails along the edges carry power: + for 5 V and − for 0 V.`
        ]
      },
      {
        heading: 'The chips',
        table: {
          head: ['Chip', 'Contains'],
          rows: [
            ['7400', 'Four 2-input NAND gates'],
            ['7402', 'Four 2-input NOR gates'],
            ['7404', 'Six NOT gates'],
            ['7408', 'Four 2-input AND gates'],
            ['7432', 'Four 2-input OR gates'],
            ['7486', 'Four 2-input XOR gates']
          ]
        },
        after: `All six have 14 pins. With the notch on the left, pin 1 is at the bottom left and the numbers run anticlockwise. Pin 7 is 0 V and pin 14 is 5 V.`
      },
      {
        heading: 'Fewest gates is not fewest chips',
        body: `<code>AB + C</code> has one AND and one OR. Built like that, it takes two chips with most of their gates unused. But <code>AB + C = ((AB)'C')'</code> needs only NANDs, so a single 7400 is enough. The Breadboard view searches for this kind of saving, so its circuit can look different from the diagram.`
      },
      {
        heading: 'With the chips you have',
        body: `A lab kit rarely has the perfect chip. Click <b>My chips</b> and enter how many of each you have. Mantiq then uses only those, for example four NANDs in place of an XOR. If your chips are not enough, it says so and names chips that would do. NAND or NOR alone can make any function, if you have enough of them. AND and OR alone cannot, because nothing in them inverts.`
      },
      {
        heading: 'Build it',
        steps: [
          `Leave the power off.`,
          `Place the chips across the gap, notch on the left.`,
          `Connect pin 14 to + and pin 7 to − on every chip.`,
          `Add the short signal wires first, then the long ones.`,
          `Connect the switches, and the LED with its resistor.`,
          `Compare every wire with the drawing, then turn the power on.`
        ],
        after: `In Mantiq, click an equation to light up its gate and wires, and click a wire to find the gate that drives it. The LED needs a resistor of about 330 Ω.`
      },
      {
        heading: 'When it does not work',
        list: [
          `<b>Nothing lights up:</b> check the power pins, and that the rails at the top and bottom are joined. On some boards the rails also have a break in the middle.`,
          `<b>A chip gets hot:</b> switch off at once. It is probably turned around, or two outputs are joined.`,
          `<b>The output flickers or is random:</b> an input is not connected to anything. Unused inputs go to 0 V or 5 V.`,
          `<b>The LED stays dark:</b> turn it around. The long leg goes to the output.`,
          `<b>A 7402 gives nonsense:</b> its outputs are on different pins from the other chips. Pin 1 is an output.`
        ]
      },
      {
        heading: 'Limits',
        body: `The view handles up to 6 variables and one breadboard. Irregular functions of 5 or 6 variables can take half a minute, and now and then one does not fit on it. Mantiq tells you when that happens.`
      }
    ],
    tries: [
      { expr: 'AB + C', view: 'breadboard' },
      { expr: 'AB + AC + BC', view: 'breadboard' },
      { expr: 'A,B,C,D: m(0,2,5,7,8,10,13,15)', view: 'breadboard' }
    ]
  },

  verilog_gate: {
    title: 'Gate level Verilog',
    tagline: 'The circuit diagram, written as code.',
    sections: [
      {
        heading: 'The idea',
        body: `Verilog describes hardware. At <b>gate level</b> you list each gate and name the wires between them. The lines are not steps that run in order. All gates exist at the same time, so you may write them in any order.`
      },
      {
        heading: 'Worked example: AB + C',
        code: `module logic_function(out, a, b, c);\ninput a, b, c;\noutput out;\n\nwire w1;\n\nand g1(w1, a, b);\nor  g2(out, c, w1);\nendmodule`,
        list: [
          `<code>module</code> names the circuit and lists its connections.`,
          `<code>wire w1</code> is the connection between the two gates.`,
          `<code>and g1(w1, a, b);</code> is one AND gate called g1. The <b>output comes first</b>, then the inputs.`
        ]
      },
      {
        heading: 'The gates you can use',
        body: `<code>and</code>, <code>or</code>, <code>not</code>, <code>nand</code>, <code>nor</code>, <code>xor</code> and <code>xnor</code> are built in. All except <code>not</code> take two or more inputs.`
      },
      {
        heading: 'The testbench',
        body: `A testbench is a second module that switches the inputs so that you can watch the output. Mantiq's testbench goes through every combination, changing the inputs every 100 time units. Open the waveform in your simulator to see the result, or add a <code>$monitor</code> line to print it.`
      },
      {
        heading: 'Watch out for',
        list: [
          `Putting an input first. <code>and g1(a, b, w1);</code> tries to drive <code>a</code>.`,
          `Connecting two gate outputs to the same wire.`,
          `A typing mistake in a wire name. Verilog may create a new, unconnected wire without an error. Put <code>\`default_nettype none</code> at the top of the file to catch it.`
        ]
      }
    ],
    tries: [
      { expr: 'AB + C', view: 'verilog' },
      { expr: `AB + A'C`, view: 'verilog' }
    ]
  },

  verilog_dataflow: {
    title: 'Dataflow Verilog',
    tagline: 'The whole function in one line.',
    sections: [
      {
        heading: 'The idea',
        body: `Instead of listing gates, you write the expression and let the tool choose the gates. <code>assign</code> connects the output to that expression for good: whenever an input changes, the output follows.`
      },
      {
        heading: 'Worked example: AB + C',
        code: `module logic_function(out, a, b, c);\ninput a, b, c;\noutput out;\n\nassign out = (c | (a & b));\nendmodule`
      },
      {
        heading: 'From algebra to Verilog',
        table: {
          head: ['Boolean', 'Verilog'],
          rows: [
            ['<code>AB</code>', '<code>a &amp; b</code>'],
            ['<code>A + B</code>', '<code>a | b</code>'],
            [`<code>A'</code>`, '<code>~a</code>'],
            ['<code>A ^ B</code>', '<code>a ^ b</code>'],
            [`<code>(AB)'</code>`, '<code>~(a &amp; b)</code>']
          ]
        }
      },
      {
        heading: 'Gate level or dataflow?',
        body: `Choose dataflow for normal work, because it is shorter and easier to check against the algebra. Choose gate level when an exercise asks for a structural description or a certain set of gates. Both describe the same truth table.`
      },
      {
        heading: 'Watch out for',
        list: [
          `<code>&amp;</code> and <code>&amp;&amp;</code>. The first works on each bit, the second asks whether both sides are not zero. For single bits they agree, for wider signals they do not.`,
          `<code>~</code> and <code>!</code>. They differ in the same way.`,
          `Leaving out brackets. <code>&amp;</code> goes before <code>^</code>, and <code>^</code> before <code>|</code>, but brackets make it clear to the reader.`
        ]
      }
    ],
    tries: [
      { expr: 'AB + C', view: 'verilog' },
      { expr: '(A + B)(C + D)', view: 'verilog' }
    ]
  }
};
