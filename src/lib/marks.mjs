// What an episode is marked as: the words, the colour of its kind, and a sign drawn in lines on a 16 by 16 square.
// The reader's rows (Marks.astro) and the editor's opening both set them from here.
export const MARKS = [
  ['Early Work', 'old', 'M3.5 2H12.5M3.5 14H12.5M4.5 2L11.5 14M11.5 2L4.5 14'],                                    // an hourglass
  ['Crossover', 'cross', 'M1.5 4.5H5.5L10.5 11.5H14.5M1.5 11.5H5.5L10.5 4.5H14.5'],                               // two lines changing places
  ['Violence', 'blood', 'M6.5 5.5H9.5V11L8 14.5L6.5 11ZM4 5.5H12M8 5.5V1.5'],                                      // a dagger
  ['Gore', 'blood', 'M8 1.5L12 8.5V11L9.5 14.5H6.5L4 11V8.5Z'],                                                    // a drop
  ['Sexual Violence', 'sex', 'M5.5 1.5H10.5L14.5 5.5V10.5L10.5 14.5H5.5L1.5 10.5V5.5ZM5 8H11'],                   // a no-entry sign
  ['Sexual Content', 'sex', 'M1.5 4V13M1.5 10H14.5V13M14.5 10V7.5H7V10M3.5 7.5H5.5V10'],                           // a bed
  ['Suicide and Self-Harm', 'harm', 'M8 14L1.5 7.5V4.5L4.5 2L8 4.5L11.5 2L14.5 4.5V7.5ZM8 4.5L6.5 7.5L9 9L8 11.5'], // a cracked heart
  ['Abuse', 'harm', 'M4 3.5V14.5H11.5V3.5M6.5 8V2M9 8V2M11.5 10L14 7.5'],                                          // a raised hand
  ['Discrimination', 'mild', 'M3 6H13M3 10H13M10.5 3L5.5 13'],                                                     // not equal
  ['Substance Use', 'mild', 'M6.5 1.5H9.5V5L11.5 7.5V14.5H4.5V7.5L6.5 5ZM4.5 10.5H11.5'],                          // a bottle
  ['Strong Language', 'mild', 'M1.5 2.5H14.5V11.5H7L4 14.5V11.5H1.5ZM5 7H11M6.5 4.5L9.5 9.5M9.5 4.5L6.5 9.5'],    // a speech bubble with a star in it
];
