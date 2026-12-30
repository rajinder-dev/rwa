const Joi = require("joi");
const {
  ROLES,
  INVESTOR_TYPE,
  OWNER_TYPE,
  ID_TYPE,
  ASSET_OWNED,
  ANNUAL_INCOME,
  NET_WORTH,
  RISK_TOLERANCE,
  INVESTMENT_EXPERIENCE,
  PRIMARY_ASSET_TYPE,
  BUSINESS_TYPE,
  NUMBER_OF_EMPLOYEES,
} = require("../applicationConstants");

exports.register = Joi.object({
  phoneNumber: Joi.string().min(9).max(15).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).max(128).required(),
  confirmPassword: Joi.string().valid(Joi.ref("password")).required().messages({
    "any.only": "Confirm password must match password",
  }),
  role: Joi.string()
    .valid(...ROLES.ALL)
    .required(),
  investorType: Joi.string().when("role", {
    is: ROLES.INVESTOR,
    then: Joi.string()
      .valid(...Object.values(INVESTOR_TYPE))
      .required()
      .messages({
        "any.only":
          "investor type must be either 'individual' or 'institution'",
        "any.required": "investor type is required",
      }),
    otherwise: Joi.forbidden(),
  }),
  ownerType: Joi.string().when("role", {
    is: ROLES.OWNER,
    then: Joi.string()
      .valid(...Object.values(OWNER_TYPE))
      .required()
      .messages({
        "any.only": "owner type must be either 'individual' or 'corporate'",
        "any.required": "owner type is required",
      }),
    otherwise: Joi.forbidden(),
  }),
  country: Joi.string().required(),

  //////////Individual type ///////////////////
  firstName: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  lastName: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  dateOfBirth: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  nationality: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  address: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  city: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  state: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  zipCode: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  idType: Joi.string()
    .valid(...Object.values(ID_TYPE))
    .when("role", {
      switch: [
        {
          is: ROLES.INVESTOR,
          then: Joi.when("investorType", {
            is: INVESTOR_TYPE.INDIVIDUAL,
            then: Joi.required(),
          }),
        },
        {
          is: ROLES.OWNER,
          then: Joi.when("ownerType", {
            is: OWNER_TYPE.INDIVIDUAL,
            then: Joi.required(),
          }),
        },
      ],
      otherwise: Joi.forbidden(),
    }),
  idNumber: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.INDIVIDUAL,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),
  ///////////////// corporatre type ///////////////////

  companyName: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INSTITUTION,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.CORPORATE,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),

  licenseNumber: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INSTITUTION,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.CORPORATE,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),

  businessType: Joi.string()
    .valid(...Object.values(BUSINESS_TYPE))
    .when("role", {
      switch: [
        {
          is: ROLES.INVESTOR,
          then: Joi.when("investorType", {
            is: INVESTOR_TYPE.INSTITUTION,
            then: Joi.required(),
          }),
        },
        {
          is: ROLES.OWNER,
          then: Joi.when("ownerType", {
            is: OWNER_TYPE.CORPORATE,
            then: Joi.required(),
          }),
        },
      ],
      otherwise: Joi.forbidden(),
    }),

  taxIdNumber: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INSTITUTION,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.CORPORATE,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),

  yearEstablished: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INSTITUTION,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.CORPORATE,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),

  numberOfEmployees: Joi.string()
    .valid(...Object.values(NUMBER_OF_EMPLOYEES))
    .when("role", {
      switch: [
        {
          is: ROLES.INVESTOR,
          then: Joi.when("investorType", {
            is: INVESTOR_TYPE.INSTITUTION,
            then: Joi.required(),
          }),
        },
        {
          is: ROLES.OWNER,
          then: Joi.when("ownerType", {
            is: OWNER_TYPE.CORPORATE,
            then: Joi.required(),
          }),
        },
      ],
      otherwise: Joi.forbidden(),
    }),

  businessAddress: Joi.string().when("role", {
    switch: [
      {
        is: ROLES.INVESTOR,
        then: Joi.when("investorType", {
          is: INVESTOR_TYPE.INSTITUTION,
          then: Joi.required(),
        }),
      },
      {
        is: ROLES.OWNER,
        then: Joi.when("ownerType", {
          is: OWNER_TYPE.CORPORATE,
          then: Joi.required(),
        }),
      },
    ],
    otherwise: Joi.forbidden(),
  }),

  ///////////////////////////////////////////
  investmentExperience: Joi.string()
    .valid(...Object.values(INVESTMENT_EXPERIENCE).map((item) => item.key))
    .when("role", {
      is: ROLES.INVESTOR,
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),

  riskTolerance: Joi.string()
    .valid(...Object.values(RISK_TOLERANCE).map((item) => item.key))
    .when("role", {
      is: ROLES.INVESTOR,
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),

  primaryInvestmentGoal: Joi.string().when("role", {
    is: ROLES.INVESTOR,
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),

  annualIncome: Joi.string()
    .valid(...Object.values(ANNUAL_INCOME)).allow("").optional(),
    // .when("role", {
    //   is: ROLES.INVESTOR,
    //   then: Joi.required(),
    //   otherwise: Joi.forbidden(),
    // }),

  netWorth: Joi.string()
    .valid(...Object.values(NET_WORTH))
    .allow("")
    .optional(),
    // .when("role", {
    //   is: ROLES.INVESTOR,
    //   then: Joi.required(),
    //   otherwise: Joi.forbidden(),
    // }),

  accreditedInvestor: Joi.boolean().when("role", {
    is: ROLES.INVESTOR,
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),

  primaryAssetType: Joi.string()
    .valid(...Object.values(PRIMARY_ASSET_TYPE))
    .when("role", {
      is: ROLES.OWNER,
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  assetsOwned: Joi.string()
    .valid(...Object.values(ASSET_OWNED).map((item) => item.key))
    .when("role", {
      is: ROLES.OWNER,
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),

  privacyPolicy: Joi.boolean().optional(),
  pdplConsent: Joi.boolean().default(false),
  newInvestmentOpportunities: Joi.boolean().optional(),
})
  .unknown(true)
  .prefs({ convert: true });

exports.login = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
  role: Joi.string().valid(...ROLES.ALL).required(),
});

exports.forgotPassword = Joi.object({
  email: Joi.string().email().required(),
  role: Joi.string().valid(...ROLES.ALL.filter((role) => role !== ROLES.ADMIN)).required(),
});

exports.resetPassword = Joi.object({
  token: Joi.string().required(),
  password: Joi.string().min(6).max(128).required(),
});

exports.checkEmailAlreadyExists = Joi.object({
  email: Joi.string().email().required(),
  role: Joi.string().valid(...ROLES.ALL.filter((role) => role !== ROLES.ADMIN)).required(),
});