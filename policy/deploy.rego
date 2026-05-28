package va_op_alpha.deploy

default allow := false

allow if {
  input.environment == "dev"
}

allow if {
  input.environment == "staging"
}

allow if {
  input.environment == "prod"
  input.signed == true
  input.provenance == "slsa-v1.1"
}
