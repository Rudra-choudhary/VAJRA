class Vajra < Formula
  desc "Review npm releases against their source before installing"
  homepage "https://github.com/Rudra-choudhary/VAJRA"
  url "https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/v0.1.0/vajra-0.1.0.zip"
  version "0.1.0"
  sha256 "ec2170f78a4512ee3b7af31ce8488922e11d0b6c8770571ed1e66a7f7fc1d414"

  depends_on "node"

  def install
    libexec.install "vajra.mjs", "LICENSE", "LICENSE-MIT", "THIRD-PARTY.txt"
    (bin/"vajra").write_env_script libexec/"vajra.mjs", PATH: "#{Formula["node"].opt_bin}:$PATH"
    chmod 0755, libexec/"vajra.mjs"
  end

  test do
    assert_match "vajra scan", shell_output("#{bin}/vajra --help")
  end
end
