# Bundled typefaces

The root layout loads these families locally so production builds can compile without fetching fonts.
The files retain the upstream Unicode coverage, including Latin and Latin Extended.

- [DM Sans 4.004](https://github.com/google/fonts/tree/97b86ff6f36da243cc5de16185f9e82eebec2970/ofl/dmsans) is used in normal weights 300–600. Its optical size is fixed at 14 to match the Google Fonts stylesheet previously used by the site. [SIL Open Font License 1.1](./dm-sans-OFL.txt)
- [Cormorant Garamond 4.001](https://github.com/google/fonts/tree/97b86ff6f36da243cc5de16185f9e82eebec2970/ofl/cormorantgaramond) is used in normal and italic weights 300–700. [SIL Open Font License 1.1](./cormorant-garamond-OFL.txt)

The pinned upstream TrueType files were converted to WOFF2 with FontTools 4.62.1 and Brotli 1.2.1.
For DM Sans, FontTools `instantiateVariableFont` fixed the `opsz` axis at 14 before compression.
