variable "environment" {
  type = string
}

variable "region" {
  type    = string
  default = "me-central2"
}

variable "project_id" {
  type = string
}

variable "kms_key_name" {
  type = string
}

variable "tags" {
  type    = map(string)
  default = {}
}

variable "enable_bucket_lock_compliance" {
  type        = bool
  description = "Explicit approval gate for irreversible GCS Bucket Lock (WORM). Default is false."
  default     = false
}
