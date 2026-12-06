{
  description = "Variant Sudoku: collaborative, touch-first variant sudoku";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs = {nixpkgs, ...}: let
    system = "x86_64-linux";
    pkgs = nixpkgs.legacyPackages.${system};
  in {
    devShells.${system}.default = pkgs.mkShell {
      packages = [pkgs.nodejs_24 pkgs.pnpm];
    };
  };
}
